import { effectiveCategory, isJadeCard, payerOf } from "./classify";
import { rentSchedule } from "./data";
import { monthOf, monthRange, round2, todayIso } from "./format";
import type { AppData, RentEntry, Transaction, Transfer } from "./types";

export type RentCredit = {
  amount: number;
  source: "recorded" | "scheduled" | "none";
  entries: RentEntry[];
  scheduleNote: string;
};

export type MonthLedger = {
  month: string;
  closed: boolean;
  // Shared spending
  sharedJFCard: number;
  sharedJadeCard: number;
  sharedOtherPaidByJF: number;
  sharedPaidByJade: number;
  sharedTotal: number;
  /** Jade's half of shared spending JF paid for. */
  jadeHalfOfJFPaid: number;
  /** JF's half of shared spending Jade paid for directly (cash or her own card). */
  jfHalfOfJadePaid: number;
  /** Jade's shared portion = shared JF paid / 2 − shared Jade paid / 2. */
  jadeSharedPortion: number;
  // Personal spending
  jfPersonal: number;
  jadePersonal: number;
  /** Jade personal charges JF paid for (e.g. on JF's card). Jade owes the full amount. */
  jadePersonalPaidByJF: number;
  /** JF personal charges Jade paid for. JF owes the full amount. */
  jfPersonalPaidByJade: number;
  // Offsets
  rent: RentCredit;
  transfersJadeToJF: number;
  transfersJFToJade: number;
  /** Positive = Jade owes JF for this month. */
  net: number;
  opening: number;
  closing: number;
  // Status
  reviewCount: number;
  reviewAmount: number;
  baby: number;
  transactionCount: number;
  statements: string[];
};

export type Ledger = {
  months: MonthLedger[];
  openingBalance: number;
  balance: number;
  totals: {
    sharedTotal: number;
    jadeSharedPortion: number;
    jadePersonalPaidByJF: number;
    jfPersonalPaidByJade: number;
    jfPersonal: number;
    jadePersonal: number;
    rent: number;
    transfersJadeToJF: number;
    transfersJFToJade: number;
    reviewCount: number;
    reviewAmount: number;
    baby: number;
  };
};

export function isActiveDate(date: string, startDate: string) {
  return !startDate || date >= startDate;
}

export function activeTransactions(data: AppData) {
  return data.transactions.filter((transaction) => !transaction.deletedAt && isActiveDate(transaction.date, data.settings.startDate));
}

export function activeTransfers(data: AppData) {
  return data.transfers.filter((transfer) => isActiveDate(transfer.date, data.settings.startDate));
}

export function rentMonthOf(entry: RentEntry) {
  return entry.month || monthOf(entry.date);
}

export function scheduledRent(month: string) {
  const entry = [...rentSchedule].reverse().find((item) => item.from <= month);
  return entry ? { amount: entry.amount, note: entry.note } : { amount: 0, note: "" };
}

export function rentCreditFor(data: AppData, month: string, currentMonth = monthOf(todayIso())): RentCredit {
  const entries = data.rentLedger.filter((entry) => rentMonthOf(entry) === month);
  const schedule = scheduledRent(month);
  if (entries.length) {
    return { amount: round2(sumAmounts(entries)), source: "recorded", entries, scheduleNote: schedule.note };
  }
  if (month <= currentMonth && schedule.amount > 0) {
    return { amount: schedule.amount, source: "scheduled", entries: [], scheduleNote: schedule.note };
  }
  return { amount: 0, source: "none", entries: [], scheduleNote: schedule.note };
}

export function ledgerMonths(data: AppData, currentMonth = monthOf(todayIso())) {
  const startMonth = monthOf(data.settings.startDate || "2026-02-28");
  const activity = [
    ...activeTransactions(data).map((transaction) => monthOf(transaction.date)),
    ...activeTransfers(data).map((transfer) => monthOf(transfer.date)),
    ...data.rentLedger.map(rentMonthOf),
    currentMonth,
  ].filter((month) => month >= startMonth);
  const lastMonth = activity.sort().at(-1) ?? startMonth;
  return monthRange(startMonth, lastMonth);
}

export function buildMonth(data: AppData, month: string, opening: number, currentMonth = monthOf(todayIso())): MonthLedger {
  const transactions = activeTransactions(data).filter((transaction) => monthOf(transaction.date) === month);
  const transfers = activeTransfers(data).filter((transfer) => monthOf(transfer.date) === month);
  const by = (predicate: (transaction: Transaction) => boolean) => round2(sumAmounts(transactions.filter(predicate)));

  const shared = (transaction: Transaction) => effectiveCategory(transaction) === "Shared";
  const sharedJFCard = by((t) => shared(t) && t.paymentMethod === "Mastercard JF");
  const sharedJadeCard = by((t) => shared(t) && isJadeCard(t));
  const sharedOtherPaidByJF = by((t) => shared(t) && payerOf(t) === "JF" && t.paymentMethod !== "Mastercard JF" && !isJadeCard(t));
  const sharedPaidByJade = by((t) => shared(t) && payerOf(t) === "Jade");
  const jadeHalfOfJFPaid = round2((sharedJFCard + sharedJadeCard + sharedOtherPaidByJF) / 2);
  const jfHalfOfJadePaid = round2(sharedPaidByJade / 2);
  const jadeSharedPortion = round2(jadeHalfOfJFPaid - jfHalfOfJadePaid);

  const jfPersonal = by((t) => effectiveCategory(t) === "JF Personal");
  const jadePersonal = by((t) => effectiveCategory(t) === "Jade Personal");
  const jadePersonalPaidByJF = by((t) => effectiveCategory(t) === "Jade Personal" && payerOf(t) === "JF");
  const jfPersonalPaidByJade = by((t) => effectiveCategory(t) === "JF Personal" && payerOf(t) === "Jade");

  const rent = rentCreditFor(data, month, currentMonth);
  const transfersJadeToJF = round2(sumAmounts(transfers.filter((transfer) => transfer.from === "Jade")));
  const transfersJFToJade = round2(sumAmounts(transfers.filter((transfer) => transfer.from === "JF")));

  const net = round2(jadeSharedPortion + jadePersonalPaidByJF - jfPersonalPaidByJade - rent.amount - transfersJadeToJF + transfersJFToJade);
  const review = transactions.filter((transaction) => effectiveCategory(transaction) === "Review");

  return {
    month,
    closed: data.settings.closedMonths.includes(month),
    sharedJFCard,
    sharedJadeCard,
    sharedOtherPaidByJF,
    sharedPaidByJade,
    sharedTotal: round2(sharedJFCard + sharedJadeCard + sharedOtherPaidByJF + sharedPaidByJade),
    jadeHalfOfJFPaid,
    jfHalfOfJadePaid,
    jadeSharedPortion,
    jfPersonal,
    jadePersonal,
    jadePersonalPaidByJF,
    jfPersonalPaidByJade,
    rent,
    transfersJadeToJF,
    transfersJFToJade,
    net,
    opening: round2(opening),
    closing: round2(opening + net),
    reviewCount: review.length,
    reviewAmount: round2(sumAmounts(review)),
    baby: by((t) => Boolean(t.babyCategory) && effectiveCategory(t) !== "Payment"),
    transactionCount: transactions.filter((transaction) => effectiveCategory(transaction) !== "Payment").length,
    statements: [...new Set(transactions.filter((transaction) => transaction.sourceType === "statement").map((transaction) => transaction.sourceId))],
  };
}

/**
 * Net balance = Jade's shared card portion − JF's rent paid by Jade
 *             − transfers from Jade to JF + transfers from JF to Jade
 *             (+ Jade personal charges JF paid − JF personal charges Jade paid)
 * Positive means Jade owes JF.
 */
export function buildLedger(data: AppData, currentMonth = monthOf(todayIso())): Ledger {
  const openingBalance = round2(data.settings.carryOverBalance || 0);
  const months: MonthLedger[] = [];
  let running = openingBalance;
  for (const month of ledgerMonths(data, currentMonth)) {
    const line = buildMonth(data, month, running, currentMonth);
    months.push(line);
    running = line.closing;
  }
  const total = (pick: (line: MonthLedger) => number) => round2(months.reduce((sum, line) => sum + pick(line), 0));
  return {
    months,
    openingBalance,
    balance: round2(running),
    totals: {
      sharedTotal: total((line) => line.sharedTotal),
      jadeSharedPortion: total((line) => line.jadeSharedPortion),
      jadePersonalPaidByJF: total((line) => line.jadePersonalPaidByJF),
      jfPersonalPaidByJade: total((line) => line.jfPersonalPaidByJade),
      jfPersonal: total((line) => line.jfPersonal),
      jadePersonal: total((line) => line.jadePersonal),
      rent: total((line) => line.rent.amount),
      transfersJadeToJF: total((line) => line.transfersJadeToJF),
      transfersJFToJade: total((line) => line.transfersJFToJade),
      reviewCount: months.reduce((sum, line) => sum + line.reviewCount, 0),
      reviewAmount: total((line) => line.reviewAmount),
      baby: total((line) => line.baby),
    },
  };
}

export function balanceCopy(balance: number) {
  if (Math.abs(balance) < 0.005) return "Settled up";
  const amount = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Math.abs(round2(balance)));
  return balance > 0 ? `Jade owes JF ${amount}` : `JF owes Jade ${amount}`;
}

export function transferCopy(transfer: Pick<Transfer, "from">) {
  return transfer.from === "Jade" ? "Jade → JF" : "JF → Jade";
}

function sumAmounts(items: { amount: number }[]) {
  return items.reduce((total, item) => total + (Number.isFinite(item.amount) ? item.amount : 0), 0);
}
