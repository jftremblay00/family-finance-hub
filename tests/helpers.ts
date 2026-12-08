import { initialData } from "@/lib/data";
import type { AppData, Transaction } from "@/lib/types";

let counter = 0;

export function tx(partial: Partial<Transaction>): Transaction {
  counter += 1;
  const paymentMethod = partial.paymentMethod ?? "Mastercard JF";
  return {
    id: `t${counter}`,
    date: "2026-03-10",
    merchant: "COSTCO WHOLESALE",
    amount: 100,
    cardholder: paymentMethod === "Mastercard Jade" ? "Jade" : "JF",
    paidBy: "JF",
    paymentMethod,
    statementMonth: "2026-03",
    category: "Shared",
    tag: "Other",
    babyCategory: "",
    classifiedBy: "rule",
    reviewReason: "",
    notes: "",
    projectId: "",
    sourceType: "statement",
    sourceId: "2026-03-bmo-mastercard",
    deletedAt: "",
    ...partial,
  };
}

export function data(partial: Partial<AppData> = {}): AppData {
  return {
    ...initialData,
    ...partial,
    settings: { ...initialData.settings, ...(partial.settings ?? {}) },
  };
}
