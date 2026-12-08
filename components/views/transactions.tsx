"use client";

import { Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { babyCategories, categories, paymentMethods, tags } from "@/lib/data";
import { cardholderForMethod, classifyTransaction, effectiveCategory, orderedRules, payerForMethod, payerOf } from "@/lib/classify";
import { currency, monthLabel, monthOf, newId, todayIso } from "@/lib/format";
import { findLikelyDuplicates } from "@/lib/statements";
import { isActiveDate } from "@/lib/settlement";
import type { BabyCategory, Category, PaymentMethod, Tag, Transaction } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select, Textarea } from "../ui/input";
import { CategoryBadge, EmptyState, FieldLabel, TransactionEditors, confirmAction, sourceLabel } from "../shared";
import { StatusBadge } from "../design-system";
import type { ViewProps } from "./types";

type Filters = { month: string; category: string; card: string; baby: string; search: string; showDeleted: boolean };

export function TransactionsView({ data, update }: ViewProps) {
  const inRange = data.transactions.filter((transaction) => isActiveDate(transaction.date, data.settings.startDate));
  const months = [...new Set(inRange.map((transaction) => monthOf(transaction.date)))].sort().reverse();
  const [filters, setFilters] = useState<Filters>({ month: months[0] ?? "All", category: "All", card: "All", baby: "All", search: "", showDeleted: false });
  const [openId, setOpenId] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const filtered = inRange
    .filter((transaction) => {
      if (Boolean(transaction.deletedAt) !== filters.showDeleted) return false;
      if (filters.month !== "All" && monthOf(transaction.date) !== filters.month) return false;
      if (filters.category !== "All" && effectiveCategory(transaction) !== filters.category) return false;
      if (filters.card !== "All" && transaction.paymentMethod !== filters.card) return false;
      if (filters.baby === "Baby" && !transaction.babyCategory) return false;
      const query = filters.search.trim().toLowerCase();
      return !query || transaction.merchant.toLowerCase().includes(query) || transaction.notes.toLowerCase().includes(query);
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.merchant.localeCompare(b.merchant));
  const total = filtered.filter((transaction) => effectiveCategory(transaction) !== "Payment").reduce((sum, transaction) => sum + transaction.amount, 0);

  function patch(id: string, change: Partial<Transaction>) {
    update((current) => ({ ...current, transactions: current.transactions.map((item) => (item.id === id ? { ...item, ...change } : item)) }), "Transaction updated");
  }

  function setDeleted(transaction: Transaction, deleted: boolean) {
    if (deleted && !confirmAction(`Delete ${transaction.merchant} (${currency(transaction.amount)})? It stays in the deleted list and won't come back on re-import.`)) return;
    patch(transaction.id, { deletedAt: deleted ? new Date().toISOString() : "" });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-[-0.02em]">Transactions</h2>
          <p className="text-sm text-muted-foreground">
            {filtered.length} shown · {currency(total)} spending · from {data.settings.startDate}
          </p>
        </div>
        <Button onClick={() => setShowAdd((value) => !value)}>
          <Plus className="size-4" /> Add transaction
        </Button>
      </div>

      {showAdd && <AddTransaction {...{ data, update }} onDone={() => setShowAdd(false)} />}

      <div className="grid gap-2 rounded-lg border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
        </div>
        <Select value={filters.month} onChange={(event) => setFilters({ ...filters, month: event.target.value })}>
          <option value="All">All months</option>
          {months.map((month) => (
            <option key={month} value={month}>
              {monthLabel(month)}
            </option>
          ))}
        </Select>
        <Select value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}>
          <option value="All">All categories</option>
          {categories.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </Select>
        <Select value={filters.card} onChange={(event) => setFilters({ ...filters, card: event.target.value })}>
          <option value="All">All cards & cash</option>
          {paymentMethods.map((method) => (
            <option key={method}>{method}</option>
          ))}
        </Select>
        <Select value={filters.baby} onChange={(event) => setFilters({ ...filters, baby: event.target.value })}>
          <option value="All">Baby and not</option>
          <option value="Baby">Baby only</option>
        </Select>
        <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
          <input type="checkbox" checked={filters.showDeleted} onChange={(event) => setFilters({ ...filters, showDeleted: event.target.checked })} className="rounded border-border" />
          Show deleted
        </label>
      </div>

      <Card>
        <CardContent className="pt-2 sm:pt-3">
          {filtered.map((transaction) => (
            <div key={transaction.id} className="border-b border-border/70 py-3 last:border-b-0">
              <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpenId(openId === transaction.id ? "" : transaction.id)}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold">{transaction.merchant}</p>
                    <CategoryBadge transaction={transaction} />
                    {transaction.babyCategory && <StatusBadge tone="coral">Baby · {transaction.babyCategory}</StatusBadge>}
                    {transaction.projectId && <StatusBadge>{data.projects.find((project) => project.id === transaction.projectId)?.name ?? "Project"}</StatusBadge>}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {transaction.date} · {transaction.cardholder} · {transaction.paymentMethod} · paid by {payerOf(transaction)}
                  </p>
                </div>
                <span className="money-figure shrink-0 text-sm font-semibold">{currency(transaction.amount)}</span>
              </button>
              {openId === transaction.id && (
                <div className="mt-3 space-y-3 rounded-lg border border-border/70 bg-muted/25 p-3">
                  <p className="text-xs text-muted-foreground">
                    {sourceLabel(data, transaction)} · Why: {transaction.reviewReason || "—"}
                  </p>
                  <TransactionEditors transaction={transaction} data={data} patch={patch} />
                  <Textarea className="min-h-14" placeholder="Note" value={transaction.notes} onChange={(event) => patch(transaction.id, { notes: event.target.value })} />
                  {transaction.deletedAt ? (
                    <Button size="sm" variant="secondary" onClick={() => setDeleted(transaction, false)}>
                      <RotateCcw className="size-4" /> Restore
                    </Button>
                  ) : (
                    <Button size="sm" variant="danger" onClick={() => setDeleted(transaction, true)}>
                      <Trash2 className="size-4" /> Delete
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
          {!filtered.length && <EmptyState title="No transactions found" detail="Change the filters, or import a statement." />}
        </CardContent>
      </Card>
    </div>
  );
}

export function AddTransaction({ data, update, onDone, baby = false }: Pick<ViewProps, "data" | "update"> & { onDone?: () => void; baby?: boolean }) {
  const [form, setForm] = useState({
    date: todayIso(),
    merchant: "",
    amount: "",
    paymentMethod: "Cash JF" as PaymentMethod,
    category: "auto" as Category | "auto",
    tag: (baby ? "Baby" : "Other") as Tag,
    babyCategory: (baby ? "Other" : "") as BabyCategory | "",
    projectId: "",
    notes: "",
  });
  const amount = Number(form.amount);
  const duplicates = form.amount && form.date ? findLikelyDuplicates(data, { amount, date: form.date }) : [];

  function save() {
    if (!form.date || !form.merchant.trim() || !form.amount) return;
    const id = newId("manual");
    const base = {
      id,
      date: form.date,
      merchant: form.merchant.trim().toUpperCase(),
      amount,
      cardholder: cardholderForMethod(form.paymentMethod),
      paidBy: payerForMethod(form.paymentMethod),
      paymentMethod: form.paymentMethod,
      statementMonth: monthOf(form.date),
      babyCategory: form.babyCategory,
      notes: form.notes.trim(),
      projectId: form.projectId,
      sourceType: "manual" as const,
      sourceId: id,
      deletedAt: "",
    };
    const classification =
      form.category === "auto" ? classifyTransaction(base, orderedRules(data.rules)) : { category: form.category, tag: form.tag, classifiedBy: "manual" as const, reviewReason: "Set by hand" };
    const transaction: Transaction = { ...base, ...classification, tag: form.category === "auto" && form.tag === "Other" ? classification.tag : form.tag };
    update((current) => ({ ...current, transactions: [transaction, ...current.transactions] }), "Transaction added");
    setForm({ ...form, merchant: "", amount: "", notes: "" });
    onDone?.();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{baby ? "Add a baby purchase" : "Add a transaction"}</CardTitle>
        <p className="text-sm text-muted-foreground">For cash or anything not on a statement. Mastercard charges arrive with the statement: scan the receipt instead and it will be matched.</p>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FieldLabel label="Date">
          <Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </FieldLabel>
        <FieldLabel label={baby ? "Item / store" : "Merchant"}>
          <Input value={form.merchant} onChange={(event) => setForm({ ...form, merchant: event.target.value })} />
        </FieldLabel>
        <FieldLabel label="Amount">
          <Input type="number" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
        </FieldLabel>
        <FieldLabel label="Paid with">
          <Select value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value as PaymentMethod })}>
            {paymentMethods.map((method) => (
              <option key={method}>{method}</option>
            ))}
          </Select>
        </FieldLabel>
        <FieldLabel label="Counts as">
          <Select value={form.paymentMethod === "Mastercard Jade" ? "Shared" : form.category} disabled={form.paymentMethod === "Mastercard Jade"} onChange={(event) => setForm({ ...form, category: event.target.value as Category | "auto" })}>
            <option value="auto">Use merchant rules</option>
            {categories
              .filter((category) => category !== "Payment")
              .map((category) => (
                <option key={category}>{category}</option>
              ))}
          </Select>
        </FieldLabel>
        <FieldLabel label="Tag">
          <Select value={form.tag} onChange={(event) => setForm({ ...form, tag: event.target.value as Tag })}>
            {tags.map((tag) => (
              <option key={tag}>{tag}</option>
            ))}
          </Select>
        </FieldLabel>
        <FieldLabel label="Baby">
          <Select value={form.babyCategory} onChange={(event) => setForm({ ...form, babyCategory: event.target.value as BabyCategory | "" })}>
            <option value="">Not baby</option>
            {babyCategories.map((category) => (
              <option key={category} value={category}>
                Baby · {category}
              </option>
            ))}
          </Select>
        </FieldLabel>
        <FieldLabel label="Project">
          <Select value={form.projectId} onChange={(event) => setForm({ ...form, projectId: event.target.value })}>
            <option value="">No project</option>
            {data.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </FieldLabel>
        <Textarea className="min-h-14 sm:col-span-2 lg:col-span-4" placeholder="Note" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
        {duplicates.length > 0 && (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm sm:col-span-2 lg:col-span-4">
            Possible duplicate: {duplicates.slice(0, 3).map((item) => `${item.merchant} on ${item.date}`).join(", ")} has the same amount.
          </p>
        )}
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
          <Button onClick={save}>
            <Plus className="size-4" /> Save
          </Button>
          {onDone && (
            <Button variant="ghost" onClick={onDone}>
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
