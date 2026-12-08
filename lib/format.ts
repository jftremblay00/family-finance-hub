export function currency(value: number) {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(round2(value));
}

export function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function monthOf(date: string) {
  return date.slice(0, 7);
}

export function monthLabel(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  if (!year || !monthIndex) return month;
  return new Intl.DateTimeFormat("en-CA", { month: "long", year: "numeric" }).format(new Date(year, monthIndex - 1, 2));
}

export function shortMonthLabel(month: string) {
  const [year, monthIndex] = month.split("-").map(Number);
  if (!year || !monthIndex) return month;
  return new Intl.DateTimeFormat("en-CA", { month: "short", year: "numeric" }).format(new Date(year, monthIndex - 1, 2));
}

export function addMonths(month: string, count: number) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthIndex - 1 + count, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Inclusive list of months from `from` to `to` (YYYY-MM). */
export function monthRange(from: string, to: string) {
  const months: string[] = [];
  let cursor = from;
  while (cursor <= to && months.length < 600) {
    months.push(cursor);
    cursor = addMonths(cursor, 1);
  }
  return months;
}

export function todayIso(now = new Date()) {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function newId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}
