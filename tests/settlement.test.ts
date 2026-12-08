import { describe, expect, it } from "vitest";
import { balanceCopy, buildLedger, buildMonth, rentCreditFor, scheduledRent } from "@/lib/settlement";
import { data, tx } from "./helpers";

describe("shared split", () => {
  it("splits shared charges on both cards 50/50: $600 JF + $400 Jade → Jade owes $500", () => {
    const d = data({
      transactions: [tx({ amount: 600, paymentMethod: "Mastercard JF" }), tx({ amount: 400, paymentMethod: "Mastercard Jade", category: "Jade Personal" })],
    });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.sharedJFCard).toBe(600);
    expect(month.sharedJadeCard).toBe(400);
    expect(month.jadeSharedPortion).toBe(500);
  });

  it("excludes personal, review, payment and deleted charges from the shared subtotal", () => {
    const d = data({
      transactions: [
        tx({ amount: 200 }),
        tx({ amount: 50, category: "JF Personal" }),
        tx({ amount: 70, category: "Review" }),
        tx({ amount: -900, category: "Payment" }),
        tx({ amount: 300, deletedAt: "2026-03-20T00:00:00Z" }),
        tx({ amount: 999, date: "2026-02-27" }),
      ],
    });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.sharedTotal).toBe(200);
    expect(month.jfPersonal).toBe(50);
    expect(month.reviewCount).toBe(1);
    expect(month.jadeSharedPortion).toBe(100);
  });

  it("Jade owes the full amount of a Jade personal charge JF paid for", () => {
    const d = data({ transactions: [tx({ amount: 80, category: "Jade Personal" })] });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.jadePersonalPaidByJF).toBe(80);
    expect(month.net).toBe(80);
  });

  it("credits JF's half when Jade pays a shared expense herself", () => {
    const d = data({ transactions: [tx({ amount: 120, paymentMethod: "Cash Jade", paidBy: "Jade", sourceType: "manual" })] });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.jadeSharedPortion).toBe(-60);
  });
});

describe("rent", () => {
  it("follows the schedule: $1,300 Feb–Mar, $850 Apr–May, $1,075 June, $1,300 after", () => {
    expect(scheduledRent("2026-02").amount).toBe(1300);
    expect(scheduledRent("2026-03").amount).toBe(1300);
    expect(scheduledRent("2026-04").amount).toBe(850);
    expect(scheduledRent("2026-05").amount).toBe(850);
    expect(scheduledRent("2026-06").amount).toBe(1075);
    expect(scheduledRent("2026-07").amount).toBe(1300);
    expect(scheduledRent("2026-12").amount).toBe(1300);
    expect(scheduledRent("2026-01").amount).toBe(0);
  });

  it("uses what was recorded instead of the schedule, including a recorded $0", () => {
    const d = data({ rentLedger: [{ id: "r1", month: "2026-04", date: "2026-04-01", amount: 0, description: "Not covered" }] });
    expect(rentCreditFor(d, "2026-04", "2026-12")).toMatchObject({ amount: 0, source: "recorded" });
    expect(rentCreditFor(d, "2026-05", "2026-12")).toMatchObject({ amount: 850, source: "scheduled" });
  });

  it("does not schedule rent for future months", () => {
    expect(rentCreditFor(data(), "2027-01", "2026-12").source).toBe("none");
  });
});

describe("net balance", () => {
  it("Jade's $500 shared portion minus $850 rent → JF owes Jade $350", () => {
    const d = data({
      transactions: [tx({ date: "2026-04-05", amount: 600 }), tx({ date: "2026-04-06", amount: 400, paymentMethod: "Mastercard Jade" })],
      rentLedger: [{ id: "r1", month: "2026-04", date: "2026-04-01", amount: 850, description: "" }],
    });
    const month = buildMonth(d, "2026-04", 0, "2026-04");
    expect(month.net).toBe(-350);
    expect(balanceCopy(month.net)).toBe("JF owes Jade $350.00");
  });

  it("transfers from Jade lower what she owes; transfers from JF raise it; neither is an expense", () => {
    const d = data({
      transactions: [tx({ date: "2026-04-05", amount: 1000 })],
      rentLedger: [{ id: "r1", month: "2026-04", date: "2026-04-01", amount: 0, description: "" }],
      transfers: [
        { id: "x1", date: "2026-04-20", from: "Jade", amount: 300, notes: "" },
        { id: "x2", date: "2026-04-21", from: "JF", amount: 50, notes: "" },
      ],
    });
    const month = buildMonth(d, "2026-04", 0, "2026-04");
    expect(month.sharedTotal).toBe(1000);
    expect(month.net).toBe(500 - 300 + 50);
  });

  it("carries a running balance month to month from the opening balance", () => {
    const d = data({
      settings: { startDate: "2026-02-28", carryOverBalance: 100, sheetsEndpoint: "", closedMonths: [] },
      transactions: [tx({ date: "2026-02-28", amount: 200 }), tx({ date: "2026-03-15", amount: 3000 })],
      rentLedger: [
        { id: "a", month: "2026-02", date: "2026-02-01", amount: 0, description: "" },
        { id: "b", month: "2026-03", date: "2026-03-01", amount: 1300, description: "" },
      ],
    });
    const ledger = buildLedger(d, "2026-03");
    expect(ledger.months.map((m) => m.month)).toEqual(["2026-02", "2026-03"]);
    expect(ledger.months[0]).toMatchObject({ opening: 100, net: 100, closing: 200 });
    expect(ledger.months[1]).toMatchObject({ opening: 200, net: 1500 - 1300, closing: 400 });
    expect(ledger.balance).toBe(400);
  });

  it("baby purchases are split like any other shared charge and counted once in baby spending", () => {
    const d = data({ transactions: [tx({ amount: 300, babyCategory: "Furniture" })] });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.jadeSharedPortion).toBe(150);
    expect(month.baby).toBe(300);
  });
});
