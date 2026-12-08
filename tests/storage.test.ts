import { describe, expect, it } from "vitest";
import { mergeWorkbookIntoData } from "@/lib/sheets";
import { normalizeData, reapplyRules } from "@/lib/storage";
import { data } from "./helpers";

describe("migrating older data", () => {
  const old = {
    settings: { startDate: "2026-02-28", carryOverBalance: 0 },
    transactions: [
      { id: "a", date: "2026-03-02", merchant: "IKEA", amount: 300, cardholder: "JF", paidBy: "JF", paymentMethod: "Mastercard JF", statementMonth: "2026-03", category: "Baby", tag: "Baby", notes: "", sourceType: "statement", sourceId: "s" },
      { id: "b", date: "2026-03-03", merchant: "STARBUCKS", amount: 6, cardholder: "Jade", paidBy: "Jade", paymentMethod: "Mastercard Jade", statementMonth: "2026-03", category: "Jade Personal", tag: "Coffee", notes: "", sourceType: "statement", sourceId: "s" },
    ],
    rules: [{ id: "rule-shared-0", merchantPattern: "SAVE ON", category: "Shared", tag: "Grocery", autoApply: true }, { id: "rule-123-abc", merchantPattern: "MIKU", category: "Shared", tag: "Restaurant", autoApply: true }],
    rentLedger: [{ id: "r1", date: "2026-03-01", amount: 1300, description: "Jade paid JF rent" }],
    babyPurchases: [{ id: "bp1", date: "2026-03-09", item: "Crib", category: "Furniture", amount: 450, notes: "" }, { id: "bp2", date: "2026-03-09", item: "Scan", category: "Other", amount: 9, notes: "From receipt scanner" }],
    registry: [{ id: "reg-x", item: "Crib", category: "Furniture", status: "Needed", estimatedCost: 400, notes: "" }],
  };

  it("turns the old Baby category into a baby flag waiting for review", () => {
    const d = normalizeData(old);
    expect(d.transactions.find((t) => t.id === "a")).toMatchObject({ category: "Review", babyCategory: "Other" });
  });

  it("makes Jade's card shared and paid by JF", () => {
    expect(normalizeData(old).transactions.find((t) => t.id === "b")).toMatchObject({ category: "Shared", paidBy: "JF", classifiedBy: "jade-card" });
  });

  it("moves old baby purchases into the ledger once, skipping receipt copies", () => {
    const once = normalizeData(old);
    const twice = normalizeData({ ...once, babyPurchases: old.babyPurchases } as unknown as Record<string, unknown>);
    expect(once.transactions.filter((t) => t.id.startsWith("baby-migrated-"))).toHaveLength(1);
    expect(twice.transactions.filter((t) => t.id.startsWith("baby-migrated-"))).toHaveLength(1);
  });

  it("replaces old built-in rules with the current ones and keeps saved rules first", () => {
    const rules = normalizeData(old).rules;
    expect(rules[0].id).toBe("rule-123-abc");
    expect(rules.some((r) => r.id === "rule-shared-0")).toBe(false);
    expect(rules.some((r) => r.id === "default-save-on")).toBe(true);
  });

  it("gives rent entries a rent month", () => {
    expect(normalizeData(old).rentLedger[0].month).toBe("2026-03");
  });

  it("re-runs rules only over review items that weren't chosen by hand", () => {
    const d = normalizeData({ ...old, transactions: [{ id: "c", date: "2026-03-04", merchant: "SAVE-ON-FOODS 12", amount: 40, paymentMethod: "Mastercard JF", category: "Review", sourceType: "statement", sourceId: "s" }] });
    const result = reapplyRules(d);
    expect(result.changed).toBe(1);
    expect(result.data.transactions[0].category).toBe("Shared");
  });
});

describe("Google Sheets merge", () => {
  it("keeps local tabs the sheet doesn't have, and reads text dates and numbers", () => {
    const local = data({ transfers: [{ id: "x", date: "2026-04-01", from: "Jade", amount: 100, notes: "" }] });
    const { data: merged, missingTabs } = mergeWorkbookIntoData(
      local,
      {
        Settings: [{ startDate: "2026-02-28", carryOverBalance: "25", closedMonths: "2026-03" }],
        Transactions: [{ id: "t", date: "2026-03-05T08:00:00.000Z", merchant: "COSTCO", amount: "12.5", paymentMethod: "Mastercard JF", category: "Shared", sourceType: "statement", sourceId: "s" }],
        "Rent Ledger": [{ id: "r", month: "2026-03-01T08:00:00.000Z", date: "2026-03-01", amount: "1300", description: "" }],
      },
      "https://script.google.com/x/exec",
    );
    expect(merged.transfers).toHaveLength(1);
    expect(missingTabs).toContain("Transfers");
    expect(merged.transactions[0]).toMatchObject({ date: "2026-03-05", amount: 12.5 });
    expect(merged.rentLedger[0].month).toBe("2026-03");
    expect(merged.settings).toMatchObject({ carryOverBalance: 25, closedMonths: ["2026-03"] });
  });
});

describe("Apps Script copy", () => {
  it("matches docs/google-apps-script.gs", async () => {
    const { readFileSync } = await import("node:fs");
    const { appsScriptSource } = await import("@/lib/apps-script");
    expect(appsScriptSource).toBe(readFileSync("docs/google-apps-script.gs", "utf8"));
  });
});
