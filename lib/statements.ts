import { classifyTransaction, orderedRules } from "./classify";
import { monthLabel, monthOf } from "./format";
import { isActiveDate } from "./settlement";
import type { AppData, ImportHistory, Person, RegistryItem, Rule, Transaction } from "./types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function makeStatementSourceId(fileName: string, statementMonth: string) {
  const lower = fileName.toLowerCase();
  const issuer = lower.includes("bmo") ? "bmo-mastercard" : "";
  const base =
    issuer ||
    fileName
      .replace(/\.pdf$/i, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return `${statementMonth}-${base || "statement"}`;
}

export function transactionFingerprint(transaction: Pick<Transaction, "date" | "merchant" | "amount" | "cardholder">) {
  return [transaction.date, transaction.merchant.toUpperCase().replace(/\s+/g, " ").trim(), transaction.amount.toFixed(2), transaction.cardholder].join("|");
}

/** BMO shows a payment from a bank account as "TRSF FROM/DE ACCT/CPT 0831-XXXX-002". */
export function isBankTransferPayment(merchant: string) {
  const normalized = merchant.toUpperCase().replace(/\s+/g, " ").trim();
  return /\bTRSF\s+(FROM|DE)\b/.test(normalized) || /\bACCT\s*\/\s*CPT\b/.test(normalized);
}

export function isCardPaymentLine(merchant: string, amount: number) {
  if (isBankTransferPayment(merchant)) return true;
  const normalized = merchant.toUpperCase().replace(/\s+/g, " ").trim();
  const paymentPattern =
    /\b(PAYMENT RECEIVED|THANK YOU|AUTOMATIC PAYMENT|AUTO PAYMENT|ONLINE PAYMENT|BILL PAYMENT|PREAUTHORIZED PAYMENT|PRE-AUTHORIZED PAYMENT|CREDIT CARD PAYMENT|PAIEMENT|MERCI)\b/;
  if (paymentPattern.test(normalized)) return true;
  // A credit that says PAYMENT/PMT is a payment. Other credits (refunds) stay in the ledger.
  return amount < 0 && /\b(PAYMENT|PAY|PMT|PYMT|PAIEMENT|TRSF|TRANSFER|VIREMENT)\b/.test(normalized);
}

/** Statement lines show "Dec 28" without a year: a January statement can contain December charges. */
export function statementDate(monthName: string, day: string, statementMonth: string) {
  const statementYear = Number(statementMonth.slice(0, 4));
  const statementMonthIndex = Number(statementMonth.slice(5, 7)) - 1;
  const monthIndex = MONTHS.findIndex((name) => monthName.toLowerCase().startsWith(name));
  const year = monthIndex > statementMonthIndex ? statementYear - 1 : statementYear;
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
}

export function inferMonth(text: string) {
  const numericMatch = text.match(/\b(20\d{2})[-/ ](0?[1-9]|1[0-2])\b/);
  if (numericMatch) return `${numericMatch[1]}-${String(Number(numericMatch[2])).padStart(2, "0")}`;

  const monthNameMatch = text.match(
    /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b[\s.,_-]*(?:\d{1,2}[\s,]+)?(20\d{2})/i,
  );
  if (!monthNameMatch) return undefined;
  const month = MONTHS.findIndex((name) => monthNameMatch[1].toLowerCase().startsWith(name));
  return `${monthNameMatch[2]}-${String(month + 1).padStart(2, "0")}`;
}

export async function extractPdfText(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.mjs", import.meta.url).toString();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buffer }).promise;
  let text = "";
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    text += `\n${content.items.map((item) => ("str" in item ? item.str : "")).join(" ")}`;
  }
  return text;
}

export function parseStatementText(text: string, rules: Rule[], fileName = "BMO Mastercard statement.pdf", statementMonthOverride?: string): Transaction[] {
  const statementMonth = statementMonthOverride || inferMonth(`${fileName}\n${text}`) || new Date().toISOString().slice(0, 7);
  const sourceId = makeStatementSourceId(fileName, statementMonth);
  const ordered = orderedRules(rules);
  let cardholder: Person = "JF";
  const transactions: Transaction[] = [];
  const lines = text.split(/\n|(?=\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+\d{1,2}\b)/i);
  const stamp = Date.now();

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, " ").trim();
    if (/jade/i.test(line) && /card ?holder|transactions|account|card number/i.test(line)) cardholder = "Jade";
    if (/\bJF\b|jean|fred/i.test(line) && /card ?holder|transactions|account|card number/i.test(line)) cardholder = "JF";

    const match = line.match(/\b([A-Z][a-z]{2,8})\.?\s+(\d{1,2})\s+(.+?)\s+(-?\$?\d{1,3}(?:,\d{3})*(?:\.\d{2}))\b(?:\s*(CR)\b)?/);
    if (!match) continue;
    const [, monthName, day, rawMerchant, amountText, creditMark] = match;
    if (!MONTHS.some((name) => monthName.toLowerCase().startsWith(name))) continue;

    // BMO lists transaction date then posting date: drop a leading second date from the description.
    const merchant = rawMerchant.replace(/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+\d{1,2}\s+/i, "").trim().toUpperCase();
    // Credits can be printed as "1,500.00 CR" instead of with a minus sign.
    const parsedAmount = Number(amountText.replace(/[$,]/g, ""));
    const amount = creditMark ? -Math.abs(parsedAmount) : parsedAmount;
    const paymentMethod = cardholder === "Jade" ? ("Mastercard Jade" as const) : ("Mastercard JF" as const);
    const base = {
      id: `stmt-${stamp}-${transactions.length}`,
      date: statementDate(monthName, day, statementMonth),
      merchant,
      amount,
      cardholder,
      paidBy: "JF" as const,
      paymentMethod,
      statementMonth,
      babyCategory: "" as const,
      notes: "",
      projectId: "",
      sourceType: "statement" as const,
      sourceId,
      deletedAt: "",
    };
    transactions.push({ ...base, ...classifyTransaction(base, ordered, isCardPaymentLine(merchant, amount)) });
  }

  return transactions;
}

export type ImportPlan = {
  history: ImportHistory;
  /** Transactions that will be added (after carrying over edits and merging receipts). */
  incoming: Transaction[];
  duplicates: number;
  beforeStartDate: number;
  receiptMatches: number;
  carriedEdits: number;
  replacing: boolean;
  /** Transaction ids removed by this import (old statement lines and merged receipts). */
  removedIds: string[];
};

/**
 * Plan a statement import.
 * - A statement that was already imported is replaced: lines that still match keep their id, notes,
 *   project, baby flag, deletion and any manual classification.
 * - Lines that already exist from another source are skipped. Identical lines within one statement
 *   (two coffees on the same day) are all kept.
 * - A scanned receipt for the same Mastercard charge is merged into the statement line.
 */
export function planStatementImport(data: AppData, parsed: Transaction[], fileName: string, statementMonth: string): ImportPlan {
  const inRange = parsed.filter((transaction) => isActiveDate(transaction.date, data.settings.startDate));
  const sourceId = inRange[0]?.sourceId ?? parsed[0]?.sourceId ?? makeStatementSourceId(fileName, statementMonth);
  const previous = data.transactions.filter((transaction) => transaction.sourceId === sourceId);
  const others = data.transactions.filter((transaction) => transaction.sourceId !== sourceId);
  const replacing = previous.length > 0 || data.imports.some((item) => item.sourceId === sourceId);

  const previousByPrint = groupByFingerprint(previous);
  const otherCounts = countFingerprints(others.filter((transaction) => transaction.sourceType !== "receipt"));
  const receipts = others.filter((transaction) => transaction.sourceType === "receipt" && !transaction.deletedAt);
  const usedReceipts = new Set<string>();

  const incoming: Transaction[] = [];
  let duplicates = 0;
  let receiptMatches = 0;
  let carriedEdits = 0;

  for (const transaction of inRange) {
    const print = transactionFingerprint(transaction);
    const old = previousByPrint.get(print)?.shift();
    if (old) {
      incoming.push(carryOver(transaction, old));
      carriedEdits += 1;
      continue;
    }
    if ((otherCounts.get(print) ?? 0) > 0) {
      otherCounts.set(print, (otherCounts.get(print) ?? 0) - 1);
      duplicates += 1;
      continue;
    }
    const receipt = receipts.find((item) => !usedReceipts.has(item.id) && receiptMatchesCharge(item, transaction));
    if (receipt) {
      usedReceipts.add(receipt.id);
      receiptMatches += 1;
      incoming.push({
        ...carryOver(transaction, receipt),
        notes: [receipt.notes, `Matched scanned receipt (${receipt.date}).`].filter(Boolean).join(" "),
      });
      continue;
    }
    incoming.push(transaction);
  }

  const history: ImportHistory = {
    id: `imp-${Date.now()}`,
    sourceId,
    statementName: fileName.replace(/\.pdf$/i, ""),
    statementPeriod: monthLabel(statementMonth),
    fileName,
    importedAt: new Date().toISOString(),
    statementMonth,
    transactions: incoming.length,
    reviewItems: incoming.filter((transaction) => transaction.category === "Review" && !transaction.deletedAt).length,
  };

  return {
    history,
    incoming,
    duplicates,
    beforeStartDate: parsed.length - inRange.length,
    receiptMatches,
    carriedEdits,
    replacing,
    removedIds: [...previous.map((transaction) => transaction.id), ...usedReceipts],
  };
}

export function applyImportPlan(data: AppData, plan: ImportPlan): AppData {
  const removed = new Set(plan.removedIds);
  const keptIds = new Set(plan.incoming.map((transaction) => transaction.id));
  return {
    ...data,
    transactions: [...plan.incoming, ...data.transactions.filter((transaction) => !removed.has(transaction.id))],
    imports: [plan.history, ...data.imports.filter((item) => item.sourceId !== plan.history.sourceId)],
    registry: unlinkMissing(data.registry, (id) => removed.has(id) && !keptIds.has(id)),
  };
}

export function deleteStatement(data: AppData, statement: Pick<ImportHistory, "sourceId">): AppData {
  const removed = new Set(data.transactions.filter((transaction) => transaction.sourceId === statement.sourceId).map((transaction) => transaction.id));
  return {
    ...data,
    transactions: data.transactions.filter((transaction) => !removed.has(transaction.id)),
    imports: data.imports.filter((item) => item.sourceId !== statement.sourceId),
    registry: unlinkMissing(data.registry, (id) => removed.has(id)),
  };
}

function unlinkMissing(registry: RegistryItem[], isRemoved: (id: string) => boolean) {
  return registry.map((item) => (item.transactionId && isRemoved(item.transactionId) ? { ...item, transactionId: "" } : item));
}

function carryOver(fresh: Transaction, old: Transaction): Transaction {
  const keepClassification = old.classifiedBy === "manual";
  return {
    ...fresh,
    id: old.id,
    notes: old.notes,
    projectId: old.projectId,
    babyCategory: old.babyCategory,
    deletedAt: old.sourceType === "receipt" ? "" : old.deletedAt,
    ...(keepClassification && fresh.category !== "Payment" ? { category: old.category, tag: old.tag, classifiedBy: old.classifiedBy, reviewReason: old.reviewReason } : {}),
  };
}

function receiptMatchesCharge(receipt: Transaction, charge: Transaction) {
  if (receipt.paymentMethod !== charge.paymentMethod) return false;
  if (Math.abs(receipt.amount - charge.amount) > 0.005) return false;
  const days = Math.abs(Date.parse(receipt.date) - Date.parse(charge.date)) / 86400000;
  return days <= 4;
}

function groupByFingerprint(transactions: Transaction[]) {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const print = transactionFingerprint(transaction);
    groups.set(print, [...(groups.get(print) ?? []), transaction]);
  }
  return groups;
}

function countFingerprints(transactions: Transaction[]) {
  const counts = new Map<string, number>();
  for (const transaction of transactions) {
    const print = transactionFingerprint(transaction);
    counts.set(print, (counts.get(print) ?? 0) + 1);
  }
  return counts;
}

/** Possible duplicates of a new manual or receipt entry already in the ledger. */
export function findLikelyDuplicates(data: AppData, candidate: Pick<Transaction, "amount" | "date">) {
  return data.transactions.filter(
    (transaction) =>
      !transaction.deletedAt &&
      Math.abs(transaction.amount - candidate.amount) < 0.005 &&
      Math.abs(Date.parse(transaction.date) - Date.parse(candidate.date)) / 86400000 <= 4,
  );
}

export async function runReceiptOcr(file: File) {
  const { recognize } = await import("tesseract.js");
  const result = await recognize(file, "eng");
  return parseReceiptText(result.data.text);
}

export function parseReceiptText(text: string) {
  const lines = text.split(/\n/).map((line) => line.trim()).filter(Boolean);
  const merchant = lines.find((line) => /[A-Za-z]{3,}/.test(line))?.slice(0, 42) ?? "Receipt merchant";
  const dateMatch = text.match(/\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/);
  const totalLines = lines.filter((line) => /total|amount|balance/i.test(line));
  const amountMatch = [...totalLines, ...lines].join("\n").match(/(-?\$?\d{1,4}(?:,\d{3})*(?:\.\d{2}))/g);
  const amount = amountMatch ? Number(amountMatch.at(-1)?.replace(/[$,]/g, "")) : 0;
  return { merchant, date: normalizeReceiptDate(dateMatch?.[1]), amount };
}

function normalizeReceiptDate(value?: string) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const parts = value.replaceAll("/", "-").split("-").map(Number);
  if (parts[0] > 1900) return `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${String(parts[2]).padStart(2, "0")}`;
  const year = parts[2] < 100 ? 2000 + parts[2] : parts[2];
  return `${year}-${String(parts[0]).padStart(2, "0")}-${String(parts[1]).padStart(2, "0")}`;
}

export function statementMonthsOf(transactions: Transaction[]) {
  return [...new Set(transactions.map((transaction) => monthOf(transaction.date)))].sort();
}
