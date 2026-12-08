"use client";

import { CheckCircle2, ChevronLeft, ChevronRight, Lock, Unlock } from "lucide-react";
import { useState } from "react";
import { effectiveCategory, isJadeCard, payerOf } from "@/lib/classify";
import { currency, monthLabel, monthOf, shortMonthLabel } from "@/lib/format";
import { activeTransactions, activeTransfers, balanceCopy, type Ledger, type MonthLedger } from "@/lib/settlement";
import type { Transaction } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { cn } from "../ui/utils";
import { PageIntro, StatusBadge } from "../design-system";
import { CategoryBadge, EmptyState, MathRow, TransactionEditors, confirmAction } from "../shared";
import { RentEditor } from "./settle";
import type { ViewProps } from "./types";

export function MonthStatus({ line }: { line: MonthLedger }) {
  if (line.closed) return <StatusBadge tone="mint">Closed</StatusBadge>;
  if (line.reviewCount) return <StatusBadge tone="lavender">{line.reviewCount} to review</StatusBadge>;
  return <StatusBadge tone="paper">Open</StatusBadge>;
}

export function MonthTable({ ledger, limit, onOpen }: { ledger: Ledger; limit?: number; onOpen: (month: string) => void }) {
  const lines = [...ledger.months].reverse().slice(0, limit ?? ledger.months.length);
  if (!lines.length) return <EmptyState title="No months yet" detail="Import a statement to get started." />;
  return (
    <>
      <div className="space-y-2 md:hidden">
        {lines.map((line) => (
          <button key={line.month} onClick={() => onOpen(line.month)} className="w-full rounded-lg border border-border/80 bg-card p-4 text-left shadow-soft">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold">{monthLabel(line.month)}</p>
              <MonthStatus line={line} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
              <div>
                Jade&apos;s half
                <p className="money-figure mt-0.5 text-sm font-semibold text-foreground">{currency(line.jadeSharedPortion)}</p>
              </div>
              <div>
                Rent credit
                <p className="money-figure mt-0.5 text-sm font-semibold text-foreground">{currency(line.rent.amount)}</p>
              </div>
              <div>
                Balance
                <p className={cn("money-figure mt-0.5 text-sm font-semibold", line.closing >= 0 ? "text-foreground" : "text-accent")}>{currency(line.closing)}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-card shadow-soft md:block">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
            <tr>
              {["Month", "Shared", "Jade's half", "Rent credit", "Transfers", "Month net", "Balance", "Status"].map((header) => (
                <th key={header} className={cn("px-4 py-3 font-semibold", header !== "Month" && header !== "Status" && "text-right")}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.month} onClick={() => onOpen(line.month)} className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted/30">
                <td className="px-4 py-3 font-semibold">{monthLabel(line.month)}</td>
                <td className="money-figure px-4 py-3 text-right">{currency(line.sharedTotal)}</td>
                <td className="money-figure px-4 py-3 text-right">{currency(line.jadeSharedPortion)}</td>
                <td className="money-figure px-4 py-3 text-right">
                  {currency(line.rent.amount)}
                  {line.rent.source === "scheduled" && <span className="ml-1 text-xs text-muted-foreground">sched.</span>}
                </td>
                <td className="money-figure px-4 py-3 text-right">{line.transfersJadeToJF || line.transfersJFToJade ? currency(line.transfersJFToJade - line.transfersJadeToJF) : "—"}</td>
                <td className="money-figure px-4 py-3 text-right">{currency(line.net)}</td>
                <td className={cn("money-figure px-4 py-3 text-right font-semibold", line.closing < 0 && "text-accent")}>{currency(line.closing)}</td>
                <td className="px-4 py-3">
                  <MonthStatus line={line} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">Balance above zero: Jade owes JF. Below zero: JF owes Jade.</p>
      </div>
    </>
  );
}

export function MonthsView(props: ViewProps & { month: string; setMonth: (month: string) => void }) {
  const { ledger, month, setMonth } = props;
  const line = ledger.months.find((item) => item.month === month);
  if (!line) {
    return (
      <div className="space-y-6">
        <PageIntro eyebrow="Month by month" title="Where each month landed." description="Open a month to see its math, check off what's done, and close it." />
        <MonthTable ledger={ledger} onOpen={setMonth} />
      </div>
    );
  }
  return <MonthDetail {...props} line={line} />;
}

function MonthDetail({ data, ledger, update, go, line, setMonth }: ViewProps & { line: MonthLedger; setMonth: (month: string) => void }) {
  const index = ledger.months.findIndex((item) => item.month === line.month);
  const previous = ledger.months[index - 1];
  const next = ledger.months[index + 1];
  const transactions = activeTransactions(data).filter((transaction) => monthOf(transaction.date) === line.month);
  const transfers = activeTransfers(data).filter((transfer) => monthOf(transfer.date) === line.month);
  const statements = data.imports.filter((item) => line.statements.includes(item.sourceId));

  function patch(id: string, change: Partial<Transaction>) {
    update((current) => ({ ...current, transactions: current.transactions.map((item) => (item.id === id ? { ...item, ...change } : item)) }), "Transaction updated");
  }

  function toggleClosed() {
    if (!line.closed && line.reviewCount && !confirmAction(`${line.reviewCount} charge(s) are still in review and not counted. Close ${monthLabel(line.month)} anyway?`)) return;
    update(
      (current) => ({
        ...current,
        settings: {
          ...current.settings,
          closedMonths: line.closed ? current.settings.closedMonths.filter((item) => item !== line.month) : [...current.settings.closedMonths, line.month].sort(),
        },
      }),
      line.closed ? `${monthLabel(line.month)} reopened` : `${monthLabel(line.month)} closed`,
    );
  }

  const groups: { title: string; items: Transaction[] }[] = [
    { title: "Needs review (not counted yet)", items: transactions.filter((t) => effectiveCategory(t) === "Review") },
    { title: "Shared · JF's card", items: transactions.filter((t) => effectiveCategory(t) === "Shared" && t.paymentMethod === "Mastercard JF") },
    { title: "Shared · Jade's card", items: transactions.filter((t) => effectiveCategory(t) === "Shared" && isJadeCard(t)) },
    { title: "Shared · paid another way", items: transactions.filter((t) => effectiveCategory(t) === "Shared" && t.paymentMethod !== "Mastercard JF" && !isJadeCard(t)) },
    { title: "JF personal", items: transactions.filter((t) => effectiveCategory(t) === "JF Personal") },
    { title: "Jade personal", items: transactions.filter((t) => effectiveCategory(t) === "Jade Personal") },
    { title: "Card payments (not spending)", items: transactions.filter((t) => effectiveCategory(t) === "Payment") },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" onClick={() => setMonth("")}>
          <ChevronLeft className="size-4" /> All months
        </Button>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" disabled={!previous} onClick={() => previous && setMonth(previous.month)}>
            <ChevronLeft className="size-4" /> {previous ? shortMonthLabel(previous.month) : ""}
          </Button>
          <Button variant="secondary" size="sm" disabled={!next} onClick={() => next && setMonth(next.month)}>
            {next ? shortMonthLabel(next.month) : ""} <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <PageIntro
        eyebrow={monthLabel(line.month)}
        title={line.net === 0 ? "Even this month." : line.net > 0 ? `Jade owes JF ${currency(line.net)} this month.` : `JF owes Jade ${currency(-line.net)} this month.`}
        description={`Running balance after this month: ${balanceCopy(line.closing)}.`}
        action={
          <Button variant={line.closed ? "secondary" : "primary"} onClick={toggleClosed}>
            {line.closed ? <Unlock className="size-4" /> : <Lock className="size-4" />} {line.closed ? "Reopen month" : "Close month"}
          </Button>
        }
      />

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>The math</CardTitle>
          </CardHeader>
          <CardContent>
            <MathRow label="Shared on JF's card" value={line.sharedJFCard} muted />
            <MathRow label="Shared on Jade's card" value={line.sharedJadeCard} muted />
            {line.sharedOtherPaidByJF !== 0 && <MathRow label="Shared, paid another way by JF" value={line.sharedOtherPaidByJF} muted />}
            {line.sharedPaidByJade !== 0 && <MathRow label="Shared, paid by Jade herself" value={line.sharedPaidByJade} muted />}
            <MathRow label="Jade's shared portion" hint={line.sharedPaidByJade ? "Half of what JF paid − half of what Jade paid" : `(${currency(line.sharedJFCard)} + ${currency(line.sharedJadeCard)}${line.sharedOtherPaidByJF ? ` + ${currency(line.sharedOtherPaidByJF)}` : ""}) ÷ 2`} value={line.jadeSharedPortion} sign="+" />
            {line.jadePersonalPaidByJF !== 0 && <MathRow label="Jade personal charges JF paid" value={line.jadePersonalPaidByJF} sign="+" />}
            {line.jfPersonalPaidByJade !== 0 && <MathRow label="JF personal charges Jade paid" value={line.jfPersonalPaidByJade} sign="−" />}
            <MathRow label="JF's rent paid by Jade" hint={line.rent.source === "scheduled" ? `From the schedule: ${line.rent.scheduleNote}` : line.rent.source === "recorded" ? "Recorded" : "None"} value={line.rent.amount} sign="−" />
            <MathRow label="Transfers from Jade to JF" value={line.transfersJadeToJF} sign="−" />
            <MathRow label="Transfers from JF to Jade" value={line.transfersJFToJade} sign="+" />
            <MathRow label="Month net (positive: Jade owes JF)" value={line.net} strong />
            <MathRow label="Balance carried in" value={line.opening} muted />
            <MathRow label="Balance after this month" value={line.closing} strong />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Checklist</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <ChecklistItem done={statements.length > 0} label={statements.length ? `Statement: ${statements.map((item) => item.statementName).join(", ")}` : "No statement lines in this month yet"} action={statements.length ? undefined : { label: "Import", onClick: () => go("import") }} />
              <ChecklistItem done={line.reviewCount === 0} label={line.reviewCount ? `${line.reviewCount} charge(s), ${currency(line.reviewAmount)}, to review` : "Nothing to review"} action={line.reviewCount ? { label: "Review", onClick: () => go("review") } : undefined} />
              <ChecklistItem done={line.rent.source === "recorded"} label={line.rent.source === "recorded" ? `Rent credit confirmed: ${currency(line.rent.amount)}` : line.rent.source === "scheduled" ? `Rent credit from the schedule: ${currency(line.rent.amount)}. Confirm below` : "No rent credit"} />
              <ChecklistItem done={transfers.length > 0} optional label={transfers.length ? `${transfers.length} transfer(s) recorded` : "No transfers this month"} action={{ label: "Transfers", onClick: () => go("settle") }} />
            </CardContent>
          </Card>
          <RentEditor data={data} update={update} month={line.month} line={line} />
          <Card>
            <CardContent className="grid grid-cols-2 gap-3 pt-5 text-sm sm:pt-6">
              <div>
                <p className="text-xs uppercase tracking-[0.1em] text-muted-foreground">JF personal</p>
                <p className="money-figure mt-1 font-semibold">{currency(line.jfPersonal)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.1em] text-muted-foreground">Jade personal</p>
                <p className="money-figure mt-1 font-semibold">{currency(line.jadePersonal)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.1em] text-muted-foreground">Baby</p>
                <p className="money-figure mt-1 font-semibold">{currency(line.baby)}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.1em] text-muted-foreground">Charges</p>
                <p className="money-figure mt-1 font-semibold">{line.transactionCount}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="space-y-4">
        {groups
          .filter((group) => group.items.length)
          .map((group) => (
            <TransactionGroup key={group.title} title={group.title} items={group.items} data={data} patch={patch} />
          ))}
        {!transactions.length && <EmptyState title="No charges this month" detail="Import the statement that covers this month." />}
      </section>
    </div>
  );
}

function ChecklistItem({ done, label, optional = false, action }: { done: boolean; label: string; optional?: boolean; action?: { label: string; onClick: () => void } }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2">
        <CheckCircle2 className={cn("size-4 shrink-0", done ? "text-success" : optional ? "text-muted-foreground/40" : "text-warning")} />
        {label}
      </span>
      {action && (
        <Button variant="ghost" size="sm" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

function TransactionGroup({ title, items, data, patch }: { title: string; items: Transaction[]; data: ViewProps["data"]; patch: (id: string, change: Partial<Transaction>) => void }) {
  const [open, setOpen] = useState<string>("");
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle>{title}</CardTitle>
        <span className="money-figure text-sm font-semibold">{currency(total)}</span>
      </CardHeader>
      <CardContent className="pt-0">
        {[...items]
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((item) => (
            <div key={item.id} className="border-b border-border/70 py-3 last:border-b-0">
              <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(open === item.id ? "" : item.id)}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold">{item.merchant}</p>
                    <CategoryBadge transaction={item} />
                    {item.babyCategory && <StatusBadge tone="coral">Baby</StatusBadge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.date} · {item.cardholder}&apos;s {item.paymentMethod.startsWith("Mastercard") ? "card" : item.paymentMethod} · paid by {payerOf(item)}
                    {item.reviewReason ? ` · ${item.reviewReason}` : ""}
                  </p>
                </div>
                <span className="money-figure shrink-0 text-sm font-semibold">{currency(item.amount)}</span>
              </button>
              {open === item.id && (
                <div className="mt-3">
                  <TransactionEditors transaction={item} data={data} patch={patch} compact />
                </div>
              )}
            </div>
          ))}
      </CardContent>
    </Card>
  );
}
