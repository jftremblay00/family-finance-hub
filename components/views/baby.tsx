"use client";

import { Link2, Plus, Trash2, Unlink } from "lucide-react";
import { useState } from "react";
import { babyCategories, registryStatuses } from "@/lib/data";
import { effectiveCategory, payerOf } from "@/lib/classify";
import { currency, newId } from "@/lib/format";
import { activeTransactions } from "@/lib/settlement";
import type { BabyCategory, RegistryItem, RegistryStatus } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { PageIntro, SectionHeader, StatusBadge } from "../design-system";
import { CategoryBadge, EmptyState, FieldLabel, confirmAction } from "../shared";
import { AddTransaction } from "./transactions";
import type { ViewProps } from "./types";

export function BabyView({ data, update }: ViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const babyTransactions = activeTransactions(data)
    .filter((transaction) => transaction.babyCategory && effectiveCategory(transaction) !== "Payment")
    .sort((a, b) => b.date.localeCompare(a.date));
  const total = babyTransactions.reduce((sum, transaction) => sum + transaction.amount, 0);
  const sharedTotal = babyTransactions.filter((transaction) => effectiveCategory(transaction) === "Shared").reduce((sum, transaction) => sum + transaction.amount, 0);
  const breakdown = babyCategories
    .map((category) => ({ category, amount: babyTransactions.filter((transaction) => transaction.babyCategory === category).reduce((sum, transaction) => sum + transaction.amount, 0) }))
    .filter((item) => item.amount !== 0);
  const max = Math.max(...breakdown.map((item) => item.amount), 1);

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Baby"
        title={`${currency(total)} on baby so far.`}
        description="Baby spending is any transaction flagged as baby, from statements, receipts or added by hand. Each purchase is counted once, and split like any other charge."
        action={
          <Button onClick={() => setShowAdd((value) => !value)}>
            <Plus className="size-4" /> Add baby purchase
          </Button>
        }
      />
      {showAdd && <AddTransaction data={data} update={update} baby onDone={() => setShowAdd(false)} />}

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>By category</CardTitle>
            <p className="text-sm text-muted-foreground">{currency(sharedTotal)} of it is shared 50/50.</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {breakdown.map((item) => (
              <div key={item.category} className="grid grid-cols-[110px_1fr_90px] items-center gap-3 text-sm">
                <span className="text-muted-foreground">{item.category}</span>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.max(2, (item.amount / max) * 100)}%` }} />
                </div>
                <span className="money-figure text-right font-medium">{currency(item.amount)}</span>
              </div>
            ))}
            {!breakdown.length && <EmptyState title="No baby purchases yet" detail="Flag a transaction as baby, or add one here." />}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Baby purchases</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[420px] overflow-y-auto pt-0">
            {babyTransactions.map((transaction) => (
              <div key={transaction.id} className="flex items-center justify-between gap-3 border-b border-border/70 py-3 last:border-b-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-semibold">{transaction.merchant}</p>
                    <CategoryBadge transaction={transaction} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {transaction.date} · {transaction.babyCategory} · paid by {payerOf(transaction)}
                  </p>
                </div>
                <span className="money-figure text-sm font-semibold">{currency(transaction.amount)}</span>
              </div>
            ))}
            {!babyTransactions.length && <EmptyState title="Nothing flagged yet" detail="Open a transaction and set Baby to a category." />}
          </CardContent>
        </Card>
      </section>

      <Registry data={data} update={update} />
    </div>
  );
}

function Registry({ data, update }: Pick<ViewProps, "data" | "update">) {
  const [form, setForm] = useState({ item: "", category: "Other" as BabyCategory, estimatedCost: "", notes: "" });
  const transactions = activeTransactions(data);
  const byId = new Map(data.transactions.map((transaction) => [transaction.id, transaction]));
  const linked = new Set(data.registry.map((item) => item.transactionId).filter(Boolean));
  const purchased = data.registry.filter((item) => item.status !== "Needed");
  const remaining = data.registry.filter((item) => item.status === "Needed").reduce((sum, item) => sum + item.estimatedCost, 0);

  function patch(id: string, change: Partial<RegistryItem>) {
    update((current) => ({ ...current, registry: current.registry.map((item) => (item.id === id ? { ...item, ...change } : item)) }), "Registry updated");
  }

  function link(item: RegistryItem, transactionId: string) {
    update((current) => ({
      ...current,
      registry: current.registry.map((entry) => (entry.id === item.id ? { ...entry, transactionId, status: transactionId ? ("Purchased" as RegistryStatus) : entry.status } : entry)),
      // A linked purchase is a baby purchase: flag it so it shows in baby spending (once).
      transactions: current.transactions.map((transaction) => (transaction.id === transactionId && !transaction.babyCategory ? { ...transaction, babyCategory: item.category } : transaction)),
    }), transactionId ? "Registry item linked to its purchase" : "Registry item unlinked");
  }

  function addItem() {
    if (!form.item.trim()) return;
    update(
      (current) => ({
        ...current,
        registry: [{ id: newId("reg"), item: form.item.trim(), category: form.category, status: "Needed", estimatedCost: Number(form.estimatedCost || 0), notes: form.notes.trim(), transactionId: "" }, ...current.registry],
      }),
      "Registry item added",
    );
    setForm({ ...form, item: "", estimatedCost: "", notes: "" });
  }

  return (
    <section className="space-y-4">
      <SectionHeader title="Registry" description={`${purchased.length} of ${data.registry.length} purchased or gifted · ${currency(remaining)} still needed (estimated). Link a purchase to the transaction that paid for it so it's never counted twice.`} />
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 sm:pt-6 lg:grid-cols-[1.5fr_1fr_1fr_auto] lg:items-end">
          <FieldLabel label="Item">
            <Input value={form.item} onChange={(event) => setForm({ ...form, item: event.target.value })} />
          </FieldLabel>
          <FieldLabel label="Category">
            <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as BabyCategory })}>
              {babyCategories.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
          </FieldLabel>
          <FieldLabel label="Estimated cost">
            <Input type="number" step="0.01" value={form.estimatedCost} onChange={(event) => setForm({ ...form, estimatedCost: event.target.value })} />
          </FieldLabel>
          <Button onClick={addItem}>
            <Plus className="size-4" /> Add
          </Button>
        </CardContent>
      </Card>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {data.registry.map((item) => {
          const transaction = item.transactionId ? byId.get(item.transactionId) : undefined;
          const candidates = transactions
            .filter((candidate) => candidate.id === item.transactionId || !linked.has(candidate.id))
            .filter((candidate) => candidate.babyCategory || candidate.category !== "Payment")
            .sort((a, b) => Number(Boolean(b.babyCategory)) - Number(Boolean(a.babyCategory)) || b.date.localeCompare(a.date))
            .slice(0, 150);
          return (
            <Card key={item.id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle>{item.item}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    {item.category} · est. {currency(item.estimatedCost)}
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete registry item" onClick={() => confirmAction(`Delete ${item.item} from the registry?`) && update((current) => ({ ...current, registry: current.registry.filter((entry) => entry.id !== item.id) }), "Registry item deleted")}>
                  <Trash2 className="size-4" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <Select value={item.status} onChange={(event) => patch(item.id, { status: event.target.value as RegistryStatus })}>
                  {registryStatuses.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </Select>
                {transaction ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-success/30 bg-success/10 p-3 text-sm">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 font-medium">
                        <Link2 className="size-3.5" /> {transaction.merchant}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {transaction.date} · {currency(transaction.amount)}
                        {transaction.deletedAt ? " · deleted" : ""}
                      </span>
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => link(item, "")}>
                      <Unlink className="size-4" />
                    </Button>
                  </div>
                ) : item.status === "Gifted" ? (
                  <StatusBadge tone="mint">Gift: no spending</StatusBadge>
                ) : (
                  <Select value="" onChange={(event) => link(item, event.target.value)}>
                    <option value="">Link the purchase…</option>
                    {candidates.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.babyCategory ? "★ " : ""}
                        {candidate.date} {candidate.merchant.slice(0, 28)} {currency(candidate.amount)}
                      </option>
                    ))}
                  </Select>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {!data.registry.length && <EmptyState title="No registry items yet" detail="Add what you need, then link each one to its purchase." />}
    </section>
  );
}
