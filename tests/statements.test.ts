import { describe, expect, it } from "vitest";
import { defaultRules } from "@/lib/data";
import { applyImportPlan, deleteStatement, isCardPaymentLine, parseStatementText, planStatementImport, statementDate } from "@/lib/statements";
import { data, tx } from "./helpers";

const FILE = "BMO statement 2026-04.pdf";

describe("parsing", () => {
  it("puts December charges on a January statement in the previous year", () => {
    expect(statementDate("Dec", "28", "2027-01")).toBe("2026-12-28");
    expect(statementDate("Jan", "3", "2027-01")).toBe("2027-01-03");
  });

  it("treats payments as payments and refunds as refunds", () => {
    expect(isCardPaymentLine("PAYMENT RECEIVED - THANK YOU", -1500)).toBe(true);
    expect(isCardPaymentLine("COSTCO WHOLESALE CREDIT", -40)).toBe(false);
  });

  it("parses lines, tracks the cardholder and classifies by card", () => {
    const text = [
      "Card holder JF",
      "Apr 3 SAVE-ON-FOODS #2210 84.12",
      "Apr 4 STARBUCKS #4411 6.50",
      "Apr 9 PAYMENT RECEIVED - THANK YOU -1,200.00",
      "Card holder Jade",
      "Apr 5 STARBUCKS #4411 6.50",
    ].join("\n");
    const parsed = parseStatementText(text, defaultRules, FILE);
    expect(parsed.map((t) => [t.date, t.cardholder, t.paymentMethod, t.category])).toEqual([
      ["2026-04-03", "JF", "Mastercard JF", "Shared"],
      ["2026-04-04", "JF", "Mastercard JF", "Review"],
      ["2026-04-09", "JF", "Mastercard JF", "Payment"],
      ["2026-04-05", "Jade", "Mastercard Jade", "Shared"],
    ]);
    expect(parsed.every((t) => t.paidBy === "JF" && t.sourceId === "2026-04-bmo-mastercard")).toBe(true);
  });
});

describe("importing", () => {
  const text = "Apr 4 STARBUCKS #4411 6.50\nApr 4 STARBUCKS #4411 6.50\nApr 6 COSTCO WHOLESALE 210.00";

  it("keeps two identical charges from the same statement", () => {
    const parsed = parseStatementText(text, defaultRules, FILE);
    const plan = planStatementImport(data(), parsed, FILE, "2026-04");
    expect(plan.incoming).toHaveLength(3);
    expect(plan.duplicates).toBe(0);
  });

  it("re-importing the same statement replaces it and keeps manual edits, notes, baby flags and deletions", () => {
    const first = parseStatementText(text, defaultRules, FILE);
    let d = applyImportPlan(data(), planStatementImport(data(), first, FILE, "2026-04"));
    const [coffee1, coffee2, costco] = d.transactions;
    d = {
      ...d,
      transactions: d.transactions.map((t) => {
        if (t.id === coffee1.id) return { ...t, category: "JF Personal" as const, classifiedBy: "manual" as const, notes: "my latte" };
        if (t.id === coffee2.id) return { ...t, deletedAt: "2026-04-30T00:00:00Z" };
        if (t.id === costco.id) return { ...t, babyCategory: "Diapers" as const };
        return t;
      }),
      registry: [{ id: "reg", item: "Diapers", category: "Diapers", status: "Purchased", estimatedCost: 0, notes: "", transactionId: costco.id }],
    };

    const again = parseStatementText(text, defaultRules, FILE);
    const plan = planStatementImport(d, again, FILE, "2026-04");
    expect(plan.replacing).toBe(true);
    const next = applyImportPlan(d, plan);
    expect(next.transactions).toHaveLength(3);
    expect(next.imports).toHaveLength(1);
    const byId = new Map(next.transactions.map((t) => [t.id, t]));
    expect(byId.get(coffee1.id)).toMatchObject({ category: "JF Personal", notes: "my latte" });
    expect(byId.get(coffee2.id)?.deletedAt).not.toBe("");
    expect(byId.get(costco.id)?.babyCategory).toBe("Diapers");
    expect(next.registry[0].transactionId).toBe(costco.id);
  });

  it("skips lines already in the ledger from a differently named file", () => {
    const parsed = parseStatementText(text, defaultRules, FILE);
    const d = applyImportPlan(data(), planStatementImport(data(), parsed, FILE, "2026-04"));
    const other = parseStatementText(text, defaultRules, "april.pdf", "2026-04");
    const plan = planStatementImport(d, other, "april.pdf", "2026-04");
    expect(plan.incoming).toHaveLength(0);
    expect(plan.duplicates).toBe(3);
  });

  it("merges a scanned receipt into its statement line, keeping the receipt's id and baby flag", () => {
    const receipt = tx({ id: "rcpt", date: "2026-04-05", merchant: "COSTCO", amount: 210, sourceType: "receipt", sourceId: "rcpt", babyCategory: "Feeding", category: "Shared", classifiedBy: "manual" });
    const d = data({ transactions: [receipt], registry: [{ id: "reg", item: "Bottles", category: "Feeding", status: "Purchased", estimatedCost: 0, notes: "", transactionId: "rcpt" }] });
    const parsed = parseStatementText(text, defaultRules, FILE);
    const next = applyImportPlan(d, planStatementImport(d, parsed, FILE, "2026-04"));
    expect(next.transactions).toHaveLength(3);
    const merged = next.transactions.find((t) => t.id === "rcpt");
    expect(merged).toMatchObject({ sourceType: "statement", babyCategory: "Feeding" });
    expect(next.registry[0].transactionId).toBe("rcpt");
  });

  it("ignores lines before the start date", () => {
    const parsed = parseStatementText("Feb 20 COSTCO WHOLESALE 50.00\nMar 2 COSTCO WHOLESALE 60.00", defaultRules, "bmo-2026-03.pdf");
    const plan = planStatementImport(data(), parsed, "bmo-2026-03.pdf", "2026-03");
    expect(plan.incoming).toHaveLength(1);
    expect(plan.beforeStartDate).toBe(1);
  });

  it("deleting a statement removes its lines and unlinks registry items", () => {
    const parsed = parseStatementText(text, defaultRules, FILE);
    let d = applyImportPlan(data(), planStatementImport(data(), parsed, FILE, "2026-04"));
    d = { ...d, registry: [{ id: "reg", item: "x", category: "Other", status: "Purchased", estimatedCost: 0, notes: "", transactionId: d.transactions[0].id }] };
    const next = deleteStatement(d, d.imports[0]);
    expect(next.transactions).toHaveLength(0);
    expect(next.imports).toHaveLength(0);
    expect(next.registry[0].transactionId).toBe("");
  });
});

describe("payment detection", () => {
  it("treats credits from a bank transfer as card payments", () => {
    expect(isCardPaymentLine("TRSF FROM/DE ACCT/CPT 1234-5678", -1500)).toBe(true);
    expect(isCardPaymentLine("PAIEMENT RECU - MERCI", -1500)).toBe(true);
    expect(isCardPaymentLine("TRANSFER FEE", 5)).toBe(false);
  });

  it("payments are left out of spending and the balance", async () => {
    const { buildMonth } = await import("@/lib/settlement");
    const d = data({ transactions: [tx({ amount: -1200, category: "Payment", merchant: "TRSF FROM ACCT" }), tx({ amount: 100 })] });
    const month = buildMonth(d, "2026-03", 0, "2026-02");
    expect(month.sharedTotal).toBe(100);
    expect(month.jfPersonal).toBe(0);
    expect(month.net).toBe(50);
  });
});

describe("BMO bank transfer payments", () => {
  const line = "TRSF FROM/DE ACCT/CPT 0831-XXXX-002";

  it("is a card payment whatever the sign", () => {
    expect(isCardPaymentLine(line, -1500)).toBe(true);
    expect(isCardPaymentLine(line, 1500)).toBe(true);
  });

  it("is parsed from a statement as a payment, with CR read as a credit", () => {
    const parsed = parseStatementText(`Apr 12 ${line} 1,500.00 CR\nApr 13 COSTCO WHOLESALE 20.00`, defaultRules, FILE);
    expect(parsed[0]).toMatchObject({ category: "Payment", amount: -1500, merchant: line });
    expect(parsed[1]).toMatchObject({ category: "Shared", amount: 20 });
  });

  it("fixes ones already saved in review or marked JF personal", async () => {
    const { normalizeData } = await import("@/lib/storage");
    const d = normalizeData({
      transactions: [
        { id: "p1", date: "2026-04-12", merchant: line, amount: 1500, paymentMethod: "Mastercard JF", category: "Review", sourceType: "statement", sourceId: "s" },
        { id: "p2", date: "2026-05-12", merchant: line, amount: -900, paymentMethod: "Mastercard JF", category: "JF Personal", sourceType: "statement", sourceId: "s" },
      ],
    });
    expect(d.transactions.map((t) => t.category)).toEqual(["Payment", "Payment"]);
  });
});
