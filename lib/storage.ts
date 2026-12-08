import { cardholderForMethod, classifyTransaction, isJadeCard, orderedRules, payerForMethod } from "./classify";
import { babyCategories, categories, defaultRules, initialData, isDefaultRule, paymentMethods, registryStatuses, tags } from "./data";
import { monthOf } from "./format";
import { isBankTransferPayment, makeStatementSourceId } from "./statements";
import type { AppData, BabyCategory, ClassifiedBy, ImportHistory, PaymentMethod, Person, Project, RegistryItem, RentEntry, Rule, SourceType, Transaction, Transfer } from "./types";

const key = "family-finance-hub-data";

export function loadData(): AppData {
  if (typeof window === "undefined") return initialData;
  const saved = window.localStorage.getItem(key);
  if (!saved) return initialData;
  try {
    return normalizeData(JSON.parse(saved) as Record<string, unknown>);
  } catch {
    return initialData;
  }
}

export function saveData(data: AppData) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(data));
}

export function resetData() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(key);
}

type Row = Record<string, unknown>;

const SAMPLE_RENT_IDS = new Set(["rent-mar", "rent-apr", "rent-may", "rent-jun"]);
const SAMPLE_BABY_IDS = new Set(["baby-1", "baby-2", "baby-3"]);
const SAMPLE_REGISTRY_IDS = new Set(["reg-1", "reg-2", "reg-3", "reg-4"]);
const classifiedByValues: ClassifiedBy[] = ["jade-card", "rule", "type-rule", "manual", "unmatched", "payment", "migration"];

/**
 * Bring any stored shape (older app versions, or rows pulled from Google Sheets) up to date.
 * Safe to run repeatedly.
 */
export function normalizeData(raw: Row): AppData {
  const settings = (raw.settings ?? {}) as Row;
  const rules = normalizeRules(asRows(raw.rules));
  let transactions = asRows(raw.transactions)
    .map((row, index) => normalizeTransaction(row, index))
    .filter((transaction) => transaction.sourceId !== "sample-data" && transaction.sourceId !== "2026-06-bmo-mastercard");

  // Older versions kept baby purchases in a separate list. Move them into the ledger once, for review.
  const existingIds = new Set(transactions.map((transaction) => transaction.id));
  const migratedBaby = asRows(raw.babyPurchases)
    .filter((row) => !SAMPLE_BABY_IDS.has(text(row.id)) && !/from receipt scanner/i.test(text(row.notes)))
    .map((row) => migrateBabyPurchase(row))
    .filter((transaction) => !existingIds.has(transaction.id));
  transactions = [...transactions, ...migratedBaby];

  const imports = asRows(raw.imports)
    .map((row, index) => normalizeImport(row, index))
    .filter((item) => item.id !== "imp-sample" && !/sample/i.test(item.statementName));

  return {
    settings: {
      startDate: text(settings.startDate) || initialData.settings.startDate,
      carryOverBalance: num(settings.carryOverBalance, 0),
      sheetsEndpoint: text(settings.sheetsEndpoint),
      closedMonths: normalizeMonthList(settings.closedMonths),
    },
    transactions,
    rules,
    rentLedger: asRows(raw.rentLedger)
      .filter((row) => !SAMPLE_RENT_IDS.has(text(row.id)))
      .map((row, index) => normalizeRentEntry(row, index)),
    transfers: asRows(raw.transfers).map((row, index) => normalizeTransfer(row, index)),
    registry: asRows(raw.registry)
      .filter((row) => !SAMPLE_REGISTRY_IDS.has(text(row.id)))
      .map((row, index) => normalizeRegistryItem(row, index)),
    projects: asRows(raw.projects).map((row, index) => normalizeProject(row, index)),
    imports,
  };
}

export function normalizeTransaction(row: Row, index = 0): Transaction {
  const id = text(row.id) || `transaction-${index}`;
  const date = dateText(row.date) || new Date().toISOString().slice(0, 10);
  const importedFile = text(row.notes).match(/Imported from ([^.]+(?:\.pdf)?)/i)?.[1];
  const sourceType = oneOf<SourceType>(text(row.sourceType), ["statement", "receipt", "manual"], importedFile ? "statement" : "manual");
  const storedCardholder = oneOf<Person>(text(row.cardholder), ["JF", "Jade"], "JF");
  const storedPaidBy = oneOf<Person>(text(row.paidBy), ["JF", "Jade"], "JF");
  const paymentMethod = oneOf<PaymentMethod>(text(row.paymentMethod), paymentMethods, inferPaymentMethod(sourceType, storedCardholder, storedPaidBy));
  const rawCategory = text(row.category);
  const storedBaby = oneOf<BabyCategory | "">(text(row.babyCategory), ["", ...babyCategories], "");
  const babyCategory: BabyCategory | "" = storedBaby || (rawCategory === "Baby" ? "Other" : "");

  let category = oneOf(rawCategory, categories, "Review");
  let classifiedBy = oneOf<ClassifiedBy>(text(row.classifiedBy), classifiedByValues, rawCategory && rawCategory !== "Review" ? "manual" : "unmatched");
  let reviewReason = text(row.reviewReason);
  if (rawCategory === "Baby") {
    // "Baby" used to be its own category and was left out of the split. It is now a flag on a normal category.
    category = "Review";
    classifiedBy = "migration";
    reviewReason = "Baby purchase: choose shared or personal";
  }
  if (isJadeCard({ paymentMethod }) && category !== "Payment") {
    category = "Shared";
    classifiedBy = "jade-card";
    reviewReason = "Jade's card: always shared 50/50";
  }
  // A transfer from a bank account is JF paying the card bill: never spending, whatever it was marked as.
  if (category !== "Payment" && isBankTransferPayment(text(row.merchant))) {
    category = "Payment";
    classifiedBy = "payment";
    reviewReason = "Card payment from bank account";
  }
  if (category === "Review" && !reviewReason) reviewReason = "New merchant";

  return {
    id,
    date,
    merchant: text(row.merchant) || "UNKNOWN MERCHANT",
    amount: num(row.amount, 0),
    cardholder: paymentMethod === "Other" ? storedCardholder : cardholderForMethod(paymentMethod, storedCardholder),
    paidBy: payerForMethod(paymentMethod, storedPaidBy),
    paymentMethod,
    statementMonth: monthText(row.statementMonth) || monthOf(date),
    category,
    tag: oneOf(text(row.tag), tags, "Other"),
    babyCategory,
    classifiedBy,
    reviewReason,
    notes: text(row.notes),
    projectId: text(row.projectId),
    sourceType,
    sourceId: text(row.sourceId) || (importedFile ? makeStatementSourceId(importedFile, monthText(row.statementMonth) || monthOf(date)) : id),
    deletedAt: text(row.deletedAt),
  };
}

function migrateBabyPurchase(row: Row): Transaction {
  const id = `baby-migrated-${text(row.id)}`;
  const date = dateText(row.date) || new Date().toISOString().slice(0, 10);
  return {
    id,
    date,
    merchant: (text(row.item) || "Baby purchase").toUpperCase(),
    amount: num(row.amount, 0),
    cardholder: "JF",
    paidBy: "JF",
    paymentMethod: "Other",
    statementMonth: monthOf(date),
    category: "Review",
    tag: "Baby",
    babyCategory: oneOf<BabyCategory>(text(row.category), babyCategories, "Other"),
    classifiedBy: "migration",
    reviewReason: "Moved from the old Baby list: check it isn't also on a statement, then choose who paid and the split",
    notes: text(row.notes),
    projectId: "",
    sourceType: "manual",
    sourceId: id,
    deletedAt: "",
  };
}

function inferPaymentMethod(sourceType: SourceType, cardholder: Person, paidBy: Person): PaymentMethod {
  if (sourceType === "statement") return cardholder === "Jade" ? "Mastercard Jade" : "Mastercard JF";
  if (sourceType === "receipt") return "Other";
  return paidBy === "Jade" ? "Cash Jade" : "Cash JF";
}

/** Built-in rules always use the latest patterns; a person's own rules are kept as they are. */
export function normalizeRules(rows: Row[]): Rule[] {
  const stored = rows.map((row, index) => ({
    id: text(row.id) || `rule-sheet-${index}`,
    merchantPattern: text(row.merchantPattern),
    category: oneOf(text(row.category), categories, "Review"),
    tag: oneOf(text(row.tag), tags, "Other"),
    autoApply: bool(row.autoApply, true),
  }));
  // Old built-in rules (rule-shared-N / rule-jf-N) are replaced by the current defaults.
  const custom = stored.filter((rule) => rule.merchantPattern && !isDefaultRule(rule) && !/^rule-(shared|jf)-\d+$/.test(rule.id));
  const defaults = defaultRules.map((rule) => {
    const saved = stored.find((item) => item.id === rule.id);
    return saved ? { ...rule, autoApply: saved.autoApply } : rule;
  });
  return [...custom, ...defaults];
}

export function normalizeRentEntry(row: Row, index = 0): RentEntry {
  const date = dateText(row.date);
  const month = monthText(row.month) || (date ? monthOf(date) : "");
  return {
    id: text(row.id) || `rent-${index}`,
    month,
    date: date || `${month}-01`,
    amount: num(row.amount, 0),
    description: text(row.description),
  };
}

export function normalizeTransfer(row: Row, index = 0): Transfer {
  return {
    id: text(row.id) || `transfer-${index}`,
    date: dateText(row.date) || new Date().toISOString().slice(0, 10),
    from: oneOf<Person>(text(row.from), ["JF", "Jade"], "Jade"),
    amount: Math.abs(num(row.amount, 0)),
    notes: text(row.notes),
  };
}

export function normalizeRegistryItem(row: Row, index = 0): RegistryItem {
  return {
    id: text(row.id) || `registry-${index}`,
    item: text(row.item),
    category: oneOf(text(row.category), babyCategories, "Other"),
    status: oneOf(text(row.status), registryStatuses, "Needed"),
    estimatedCost: num(row.estimatedCost, 0),
    notes: text(row.notes),
    transactionId: text(row.transactionId),
  };
}

export function normalizeProject(row: Row, index = 0): Project {
  return {
    id: text(row.id) || `project-${index}`,
    name: text(row.name) || "Untitled project",
    type: oneOf(text(row.type), ["Trip", "Project"] as const, "Project"),
    notes: text(row.notes),
    createdAt: text(row.createdAt) || new Date().toISOString(),
  };
}

export function normalizeImport(row: Row, index = 0): ImportHistory {
  const fileName = text(row.fileName);
  const statementMonth = monthText(row.statementMonth);
  return {
    id: text(row.id) || `import-${index}`,
    sourceId: text(row.sourceId) || makeStatementSourceId(fileName, statementMonth),
    statementName: text(row.statementName) || fileName.replace(/\.pdf$/i, ""),
    statementPeriod: text(row.statementPeriod) || statementMonth,
    fileName,
    importedAt: text(row.importedAt),
    statementMonth,
    transactions: num(row.transactions, 0),
    reviewItems: num(row.reviewItems, 0),
  };
}

/** Run the current rules again over items still waiting in review. Manual choices are never touched. */
export function reapplyRules(data: AppData): { data: AppData; changed: number } {
  const ordered = orderedRules(data.rules);
  let changed = 0;
  const transactions = data.transactions.map((transaction) => {
    if (transaction.deletedAt || transaction.category !== "Review" || transaction.classifiedBy === "manual" || transaction.classifiedBy === "migration") return transaction;
    const next = classifyTransaction(transaction, ordered);
    if (next.category === transaction.category && next.reviewReason === transaction.reviewReason) return transaction;
    changed += 1;
    return { ...transaction, ...next };
  });
  return { data: { ...data, transactions }, changed };
}

function normalizeMonthList(value: unknown) {
  const list = Array.isArray(value) ? value.map(String) : String(value ?? "").split(/[,\s]+/);
  return [...new Set(list.map((item) => monthText(item)).filter((item) => /^\d{4}-\d{2}$/.test(item)))].sort();
}

function asRows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter((item): item is Row => typeof item === "object" && item !== null) : [];
}

export function text(value: unknown) {
  if (value === undefined || value === null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value);
}

/** Google Sheets can turn "2026-03-05" into a timestamp: keep the calendar date. */
export function dateText(value: unknown) {
  const raw = text(value).trim();
  const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const parsed = raw ? new Date(raw) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString().slice(0, 10) : raw;
}

/** "2026-03" can come back from Sheets as a date: keep YYYY-MM. */
export function monthText(value: unknown) {
  const raw = text(value).trim();
  const match = raw.match(/^(\d{4}-\d{2})/);
  return match ? match[1] : raw;
}

export function num(value: unknown, fallback: number) {
  if (value === "" || value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(value: unknown, fallback: boolean) {
  if (typeof value === "boolean") return value;
  if (typeof value === "string" && value) return value.toLowerCase() === "true";
  return fallback;
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}
