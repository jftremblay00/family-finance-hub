import { describe, expect, it } from "vitest";
import { classifyTransaction, createRule, effectiveCategory, orderedRules, payerForMethod } from "@/lib/classify";
import { defaultRules } from "@/lib/data";

const jf = (merchant: string, amount = 25) => classifyTransaction({ merchant, amount, paymentMethod: "Mastercard JF" }, defaultRules);

describe("Jade's card", () => {
  it("is always shared, whatever the merchant", () => {
    for (const merchant of ["SPOTIFY P1234", "STARBUCKS #123", "SOME NEW SHOP"]) {
      expect(classifyTransaction({ merchant, amount: 12, paymentMethod: "Mastercard Jade" }, defaultRules).category).toBe("Shared");
    }
  });
  it("is paid by JF, who pays the whole bill", () => {
    expect(payerForMethod("Mastercard Jade")).toBe("JF");
  });
  it("counts as shared even if a stored category says otherwise", () => {
    expect(effectiveCategory({ category: "Jade Personal", paymentMethod: "Mastercard Jade" })).toBe("Shared");
    expect(effectiveCategory({ category: "Payment", paymentMethod: "Mastercard Jade" })).toBe("Payment");
  });
});

describe("JF's card merchant rules", () => {
  it.each([
    ["BCAA INSURANCE", "Shared"],
    ["HECTOR'S YOUR INDEPENDENT", "Shared"],
    ["SAVE-ON-FOODS #2210 VANCOUVER", "Shared"],
    ["COSTCO WHOLESALE W539", "Shared"],
    ["NESTERS MARKET", "Shared"],
    ["IKEA COQUITLAM", "Shared"],
    ["THE HOME DEPOT #7011", "Shared"],
    ["CDN TIRE STORE #123", "Shared"],
    ["WAL-MART #3031", "Shared"],
    ["LONDON DRUGS 12", "Shared"],
    ["AIR CANADA 0142112", "Shared"],
    ["SUNFLOWER BAKERY", "Shared"],
    ["GOOGLE *GOOGLE ONE", "JF Personal"],
    ["SPOTIFY P2A1B", "JF Personal"],
    ["TELUS MOBILITY", "JF Personal"],
    ["CLAUDE.AI SUBSCRIPTION", "JF Personal"],
    ["ADOBE *CREATIVE CLD", "JF Personal"],
    ["EQUIFAX CANADA", "JF Personal"],
    ["TRANSUNION CANADA", "JF Personal"],
    ["AMAZON PRIME*AB12C", "JF Personal"],
    ["UBER ONE MEMBERSHIP", "JF Personal"],
  ])("%s → %s", (merchant, category) => {
    expect(jf(merchant).category).toBe(category);
  });

  it("matches whole words only", () => {
    expect(jf("ST CLAUDETTE BOUTIQUE").category).toBe("Review");
  });

  it("restaurants over $50 are shared; $50 or less and exactly $50 go to review", () => {
    expect(jf("MIKU RESTAURANT", 120).category).toBe("Shared");
    expect(jf("MIKU RESTAURANT", 50.01).category).toBe("Shared");
    expect(jf("MIKU RESTAURANT", 50)).toMatchObject({ category: "Review", reviewReason: "Café/restaurant at exactly $50" });
    expect(jf("STARBUCKS #4411", 6.5).category).toBe("Review");
    expect(jf("MCDONALD'S #1234", 14).category).toBe("Review");
  });

  it("Sunflower Bakery is shared even under $50", () => {
    expect(jf("SUNFLOWER BAKERY", 12).category).toBe("Shared");
  });

  it("hotels and flights are shared; unfamiliar travel and new merchants go to review", () => {
    expect(jf("FAIRMONT HOTEL VANCOUVER", 400).category).toBe("Shared");
    expect(jf("WESTJET 838123", 300).category).toBe("Shared");
    expect(jf("HERTZ RENT A CAR", 200)).toMatchObject({ category: "Review", reviewReason: "Unfamiliar travel charge" });
    expect(jf("NEW SHOP 123", 30)).toMatchObject({ category: "Review", reviewReason: "New merchant" });
  });

  it("a remembered merchant rule beats the restaurant review rule", () => {
    const rule = createRule("CAFE MEDINA #12", "Shared", "Restaurant");
    expect(rule.merchantPattern).toBe("CAFE MEDINA");
    const result = classifyTransaction({ merchant: "CAFE MEDINA #12", amount: 20, paymentMethod: "Mastercard JF" }, orderedRules([...defaultRules, rule]));
    expect(result.category).toBe("Shared");
  });

  it("a manual override rule (Walmart as JF personal) wins over the default", () => {
    const override = { ...createRule("WALMART", "JF Personal", "Other") };
    expect(classifyTransaction({ merchant: "WALMART #12", amount: 20, paymentMethod: "Mastercard JF" }, orderedRules([...defaultRules, override])).category).toBe("JF Personal");
  });
});

describe("card payments", () => {
  it("a remembered payment rule marks future lines as payments, even on Jade's card", () => {
    const rule = createRule("ONLINE BANKING TRSF 1234", "Payment", "Other");
    const rules = orderedRules([...defaultRules, rule]);
    expect(classifyTransaction({ merchant: "ONLINE BANKING TRSF 5678", amount: -900, paymentMethod: "Mastercard JF" }, rules).category).toBe("Payment");
    expect(classifyTransaction({ merchant: "ONLINE BANKING TRSF 5678", amount: -900, paymentMethod: "Mastercard Jade" }, rules).category).toBe("Payment");
  });
});
