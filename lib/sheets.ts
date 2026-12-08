import { effectiveCategory, payerOf } from "./classify";
import { buildLedger } from "./settlement";
import { normalizeData } from "./storage";
import type { AppData } from "./types";

export type SheetWorkbook = Record<string, Record<string, unknown>[]>;

/** Tabs the app reads back from the sheet. "Monthly Summary" is written for people, never read. */
export const SYNCED_TABS = ["Settings", "Transactions", "Deleted Transactions", "Imports", "Rules", "Rent Ledger", "Transfers", "Baby Registry", "Projects"] as const;

export function exportSheets(data: AppData) {
  const ledger = buildLedger(data);
  return {
    Settings: [
      {
        startDate: data.settings.startDate,
        carryOverBalance: data.settings.carryOverBalance,
        closedMonths: data.settings.closedMonths.join(","),
      },
    ],
    Transactions: data.transactions.filter((transaction) => !transaction.deletedAt),
    "Deleted Transactions": data.transactions.filter((transaction) => transaction.deletedAt),
    Imports: data.imports,
    Rules: data.rules,
    "Rent Ledger": data.rentLedger,
    Transfers: data.transfers,
    "Baby Registry": data.registry,
    Projects: data.projects,
    "Monthly Summary": ledger.months.map((line) => ({
      month: line.month,
      sharedOnJFCard: line.sharedJFCard,
      sharedOnJadeCard: line.sharedJadeCard,
      sharedOtherPaidByJF: line.sharedOtherPaidByJF,
      sharedPaidByJade: line.sharedPaidByJade,
      jadeSharedPortion: line.jadeSharedPortion,
      jadePersonalPaidByJF: line.jadePersonalPaidByJF,
      jfPersonalPaidByJade: line.jfPersonalPaidByJade,
      rentCreditFromJade: line.rent.amount,
      rentSource: line.rent.source,
      transfersJadeToJF: line.transfersJadeToJF,
      transfersJFToJade: line.transfersJFToJade,
      monthNet: line.net,
      runningBalance: line.closing,
      jfPersonalSpending: line.jfPersonal,
      jadePersonalSpending: line.jadePersonal,
      babySpending: line.baby,
      reviewItems: line.reviewCount,
      closed: line.closed,
    })),
    "Transactions Explained": data.transactions
      .filter((transaction) => !transaction.deletedAt)
      .map((transaction) => ({
        id: transaction.id,
        date: transaction.date,
        merchant: transaction.merchant,
        amount: transaction.amount,
        cardholder: transaction.cardholder,
        paidBy: payerOf(transaction),
        countsAs: effectiveCategory(transaction),
        why: transaction.reviewReason,
        statement: transaction.sourceId,
      })),
  };
}

/** Merge a pulled workbook into local data. Tabs the sheet doesn't have keep their local values. */
export function mergeWorkbookIntoData(current: AppData, workbook: SheetWorkbook, endpoint: string): { data: AppData; missingTabs: string[] } {
  const has = (tab: string) => Array.isArray(workbook[tab]);
  const settingsRow = workbook.Settings?.[0] ?? {};
  const raw = {
    settings: {
      ...current.settings,
      ...(has("Settings") ? settingsRow : {}),
      sheetsEndpoint: endpoint,
    },
    transactions: has("Transactions") || has("Deleted Transactions") ? [...(workbook.Transactions ?? []), ...(workbook["Deleted Transactions"] ?? [])] : current.transactions,
    imports: has("Imports") ? workbook.Imports : current.imports,
    rules: has("Rules") ? workbook.Rules : current.rules,
    rentLedger: has("Rent Ledger") ? workbook["Rent Ledger"] : current.rentLedger,
    transfers: has("Transfers") ? workbook.Transfers : current.transfers,
    registry: has("Baby Registry") ? workbook["Baby Registry"] : current.registry,
    projects: has("Projects") ? workbook.Projects : current.projects,
    // Older sheets have a "Baby Purchases" tab: migrated into transactions once (idempotent).
    babyPurchases: workbook["Baby Purchases"] ?? [],
  };
  const data = normalizeData(raw as unknown as Record<string, unknown>);
  if (!has("Settings") || settingsRow.closedMonths === undefined) data.settings.closedMonths = current.settings.closedMonths;
  const missingTabs = SYNCED_TABS.filter((tab) => !has(tab) && tab !== "Deleted Transactions");
  return { data, missingTabs };
}

export function rowsToCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const escape = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  return [headers.join(","), ...rows.map((row) => headers.map((header) => escape(row[header])).join(","))].join("\n");
}

export function isAppsScriptExecUrl(value: string) {
  try {
    const url = new URL(value);
    return url.hostname === "script.google.com" && url.pathname.endsWith("/exec");
  } catch {
    return false;
  }
}

export async function pushSheets(endpoint: string, data: AppData) {
  await fetch(endpoint, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(exportSheets(data)),
  });
}

export function pullSheets(endpoint: string): Promise<SheetWorkbook> {
  const url = new URL(endpoint);
  url.searchParams.set("action", "export");
  return jsonp<SheetWorkbook | { data: SheetWorkbook }>(url.toString()).then((payload) => {
    const maybeWrapped = payload as { data?: SheetWorkbook };
    return maybeWrapped.data ?? (payload as SheetWorkbook);
  });
}

function jsonp<T>(url: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const callback = `familyFinanceHub_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const script = document.createElement("script");
    const separator = url.includes("?") ? "&" : "?";
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Refresh timed out. Open the Apps Script URL with ?action=export&callback=test and confirm it returns test({...})."));
    }, 15000);
    const cleanup = () => {
      window.clearTimeout(timer);
      script.remove();
      delete (window as typeof window & Record<string, unknown>)[callback];
    };
    (window as typeof window & Record<string, (payload: T) => void>)[callback] = (payload) => {
      cleanup();
      resolve(payload);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("Apps Script did not return valid refresh data. Confirm the deployment is /exec and access is Anyone."));
    };
    script.src = `${url}${separator}callback=${callback}`;
    document.body.appendChild(script);
  });
}
