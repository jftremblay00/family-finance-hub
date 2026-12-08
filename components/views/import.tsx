"use client";

import { FileUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { effectiveCategory } from "@/lib/classify";
import { currency, monthLabel } from "@/lib/format";
import { applyImportPlan, deleteStatement, extractPdfText, inferMonth, parseStatementText, planStatementImport, type ImportPlan } from "@/lib/statements";
import type { ImportHistory } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { PageIntro, StatusBadge } from "../design-system";
import { CategoryBadge, EmptyState, FieldLabel, confirmAction } from "../shared";
import type { ViewProps } from "./types";

type Pending = { fileName: string; text: string; statementMonth: string; plan: ImportPlan; parsedCount: number };

export function ImportView({ data, update, go }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  function plan(fileName: string, text: string, statementMonth: string): Pending {
    const parsed = parseStatementText(text, data.rules, fileName, statementMonth);
    return { fileName, text, statementMonth, parsedCount: parsed.length, plan: planStatementImport(data, parsed, fileName, statementMonth) };
  }

  async function onFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setMessage("Reading statement…");
    try {
      const text = await extractPdfText(file);
      const statementMonth = inferMonth(`${file.name}\n${text}`) ?? new Date().toISOString().slice(0, 7);
      const next = plan(file.name, text, statementMonth);
      setPending(next);
      setMessage(next.parsedCount ? "" : "No transactions were found in this PDF. Is it a BMO Mastercard statement?");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not read this PDF.");
    } finally {
      setBusy(false);
    }
  }

  function confirm() {
    if (!pending) return;
    const { plan: current } = pending;
    update((state) => applyImportPlan(state, planStatementImport(state, parseStatementText(pending.text, state.rules, pending.fileName, pending.statementMonth), pending.fileName, pending.statementMonth)), current.replacing ? "Statement replaced" : "Statement imported");
    setMessage(`${current.replacing ? "Replaced" : "Imported"} ${current.history.statementName}: ${current.incoming.length} lines, ${current.history.reviewItems} to review.`);
    setPending(null);
  }

  function remove(statement: ImportHistory) {
    if (!confirmAction(`Delete ${statement.statementName} and all ${statement.transactions} of its transactions? Manual edits on them are lost.`)) return;
    update((state) => deleteStatement(state, statement), `Deleted ${statement.statementName}`);
  }

  const incoming = pending?.plan.incoming ?? [];
  const spending = incoming.filter((transaction) => effectiveCategory(transaction) !== "Payment" && !transaction.deletedAt);
  const sum = (filter: (amount: (typeof incoming)[number]) => boolean) => spending.filter(filter).reduce((total, transaction) => total + transaction.amount, 0);

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Import" title="One statement at a time." description={`Upload a BMO Mastercard PDF. Lines before ${data.settings.startDate} are ignored, card payments are kept out of spending, and nothing is saved until you confirm.`} />

      <Card>
        <CardContent className="pt-5 sm:pt-6">
          <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 px-4 text-center transition hover:bg-muted">
            <FileUp className="mb-3 size-6 text-muted-foreground" />
            <span className="text-sm font-medium">{busy ? "Reading statement…" : "Choose a statement PDF"}</span>
            {message && <span className="mt-1 text-xs text-muted-foreground">{message}</span>}
            <input type="file" accept="application/pdf" className="sr-only" disabled={busy} onChange={(event) => { void onFile(event.target.files?.[0]); event.target.value = ""; }} />
          </label>
        </CardContent>
      </Card>

      {pending && (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle>{pending.plan.replacing ? "Replace this statement?" : "Check before importing"}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {pending.fileName}
              {pending.plan.replacing ? ". This statement was imported before: lines that still match keep their notes, baby flags, deletions and hand-picked categories." : ""}
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[200px_1fr] sm:items-end">
              <FieldLabel label="Statement month">
                <Input type="month" value={pending.statementMonth} onChange={(event) => event.target.value && setPending(plan(pending.fileName, pending.text, event.target.value))} />
              </FieldLabel>
              <p className="text-xs text-muted-foreground">Used for the year of each line (a January statement can include December). Lines are grouped by their own date.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Stat label="Lines to save" value={String(incoming.length)} />
              <Stat label="Shared, JF's card" value={currency(sum((t) => effectiveCategory(t) === "Shared" && t.paymentMethod === "Mastercard JF"))} />
              <Stat label="Jade's card (shared)" value={currency(sum((t) => t.paymentMethod === "Mastercard Jade"))} />
              <Stat label="To review" value={String(pending.plan.history.reviewItems)} />
            </div>
            <p className="text-xs text-muted-foreground">
              {pending.plan.duplicates} already in the ledger (skipped) · {pending.plan.beforeStartDate} before the start date · {pending.plan.receiptMatches} matched to scanned receipts
              {pending.plan.replacing ? ` · ${pending.plan.carriedEdits} kept their edits` : ""}
            </p>
            <div className="max-h-80 overflow-y-auto rounded-lg border border-border/70">
              {incoming.map((transaction) => (
                <div key={transaction.id} className="flex items-center justify-between gap-3 border-b border-border/60 px-3 py-2 text-sm last:border-b-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{transaction.merchant}</span>
                      <CategoryBadge transaction={transaction} />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {transaction.date} · {transaction.cardholder}
                      {transaction.reviewReason ? ` · ${transaction.reviewReason}` : ""}
                    </span>
                  </div>
                  <span className="money-figure shrink-0">{currency(transaction.amount)}</span>
                </div>
              ))}
              {!incoming.length && <EmptyState title="Nothing new to import" detail="Every line is already in the ledger or before the start date." />}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={confirm} disabled={!incoming.length && !pending.plan.replacing}>
                {pending.plan.replacing ? "Replace statement" : `Import ${incoming.length} lines`}
              </Button>
              <Button variant="ghost" onClick={() => setPending(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Imported statements</h2>
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {[...data.imports]
            .sort((a, b) => b.statementMonth.localeCompare(a.statementMonth))
            .map((item) => {
              const lines = data.transactions.filter((transaction) => transaction.sourceId === item.sourceId && !transaction.deletedAt);
              const review = lines.filter((transaction) => effectiveCategory(transaction) === "Review").length;
              return (
                <div key={item.id} className="grid gap-2 border-b border-border p-4 last:border-b-0 sm:grid-cols-[1.5fr_1fr_auto] sm:items-center">
                  <div>
                    <p className="text-sm font-medium">{item.statementName}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.statementMonth ? monthLabel(item.statementMonth) : item.statementPeriod} · imported {item.importedAt ? new Date(item.importedAt).toLocaleDateString() : "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {lines.length} lines
                    {review ? (
                      <button onClick={() => go("review")}>
                        <StatusBadge tone="lavender">{review} to review</StatusBadge>
                      </button>
                    ) : (
                      <StatusBadge tone="mint">Classified</StatusBadge>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => remove(item)}>
                    <Trash2 className="size-4" /> Delete
                  </Button>
                </div>
              );
            })}
          {!data.imports.length && <EmptyState title="No statements yet" detail="Start with the oldest statement since February 28, 2026, then go month by month." />}
        </div>
        <p className="text-xs text-muted-foreground">To replace a statement, upload the new PDF: the app recognises it and offers to replace it.</p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="money-figure mt-1 font-semibold">{value}</p>
    </div>
  );
}
