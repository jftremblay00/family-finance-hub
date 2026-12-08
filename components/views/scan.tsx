"use client";

import { Camera } from "lucide-react";
import { useState } from "react";
import { babyCategories, categories, paymentMethods, tags } from "@/lib/data";
import { cardholderForMethod, classifyTransaction, orderedRules, payerForMethod } from "@/lib/classify";
import { currency, monthOf, newId, todayIso } from "@/lib/format";
import { findLikelyDuplicates, parseReceiptText, runReceiptOcr } from "@/lib/statements";
import type { BabyCategory, Category, PaymentMethod, Tag, Transaction } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { PageIntro } from "../design-system";
import { FieldLabel } from "../shared";
import type { ViewProps } from "./types";

export function ScanView({ data, update, go }: ViewProps) {
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState({
    merchant: "",
    date: todayIso(),
    amount: "",
    paymentMethod: "Mastercard JF" as PaymentMethod,
    category: "auto" as Category | "auto",
    tag: "Other" as Tag,
    babyCategory: "" as BabyCategory | "",
    registryItem: false,
  });
  const amount = Number(receipt.amount || 0);
  const duplicates = receipt.amount ? findLikelyDuplicates(data, { amount, date: receipt.date }) : [];
  const onCard = receipt.paymentMethod.startsWith("Mastercard");

  async function onFile(file?: File) {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await runReceiptOcr(file);
      setReceipt((current) => ({ ...current, merchant: parsed.merchant, date: parsed.date, amount: parsed.amount ? String(parsed.amount) : current.amount }));
    } catch {
      const parsed = parseReceiptText(await file.text().catch(() => ""));
      setReceipt((current) => ({ ...current, merchant: parsed.merchant, date: parsed.date, amount: parsed.amount ? String(parsed.amount) : current.amount }));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!receipt.amount) return;
    const id = newId("receipt");
    const base = {
      id,
      date: receipt.date,
      merchant: (receipt.merchant || "Receipt").toUpperCase(),
      amount,
      cardholder: cardholderForMethod(receipt.paymentMethod),
      paidBy: payerForMethod(receipt.paymentMethod),
      paymentMethod: receipt.paymentMethod,
      statementMonth: monthOf(receipt.date),
      babyCategory: receipt.babyCategory,
      notes: "",
      projectId: "",
      sourceType: "receipt" as const,
      sourceId: id,
      deletedAt: "",
    };
    const classification =
      receipt.category === "auto" ? classifyTransaction(base, orderedRules(data.rules)) : { category: receipt.category, tag: receipt.tag, classifiedBy: "manual" as const, reviewReason: "Set by hand" };
    const transaction: Transaction = { ...base, ...classification, tag: receipt.tag !== "Other" ? receipt.tag : classification.tag };
    update(
      (current) => ({
        ...current,
        transactions: [transaction, ...current.transactions],
        registry:
          receipt.babyCategory && receipt.registryItem
            ? [{ id: newId("reg"), item: receipt.merchant || "Baby purchase", category: receipt.babyCategory, status: "Purchased", estimatedCost: amount, notes: "From a scanned receipt", transactionId: id }, ...current.registry]
            : current.registry,
      }),
      onCard ? "Receipt saved: it will merge with the statement line" : "Receipt saved",
    );
    go(receipt.babyCategory ? "baby" : "transactions");
  }

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Scan" title="Snap a receipt." description="Reads the store, date and total. A Mastercard receipt is merged into the matching statement line when that statement is imported, so it is never counted twice." />
      <Card>
        <CardHeader>
          <CardTitle>Receipt</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 text-center hover:bg-muted">
            <Camera className="mb-3 size-6 text-muted-foreground" />
            <span className="text-sm font-medium">{busy ? "Reading receipt…" : "Take a photo or upload an image"}</span>
            <input type="file" accept="image/*,.txt" capture="environment" className="sr-only" disabled={busy} onChange={(event) => void onFile(event.target.files?.[0])} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FieldLabel label="Store">
              <Input value={receipt.merchant} onChange={(event) => setReceipt({ ...receipt, merchant: event.target.value })} />
            </FieldLabel>
            <FieldLabel label="Date">
              <Input type="date" value={receipt.date} onChange={(event) => setReceipt({ ...receipt, date: event.target.value })} />
            </FieldLabel>
            <FieldLabel label="Total">
              <Input type="number" step="0.01" value={receipt.amount} onChange={(event) => setReceipt({ ...receipt, amount: event.target.value })} />
            </FieldLabel>
            <FieldLabel label="Paid with">
              <Select value={receipt.paymentMethod} onChange={(event) => setReceipt({ ...receipt, paymentMethod: event.target.value as PaymentMethod })}>
                {paymentMethods.map((method) => (
                  <option key={method}>{method}</option>
                ))}
              </Select>
            </FieldLabel>
            <FieldLabel label="Counts as">
              <Select value={receipt.paymentMethod === "Mastercard Jade" ? "Shared" : receipt.category} disabled={receipt.paymentMethod === "Mastercard Jade"} onChange={(event) => setReceipt({ ...receipt, category: event.target.value as Category | "auto" })}>
                <option value="auto">Use merchant rules</option>
                {categories
                  .filter((category) => category !== "Payment")
                  .map((category) => (
                    <option key={category}>{category}</option>
                  ))}
              </Select>
            </FieldLabel>
            <FieldLabel label="Tag">
              <Select value={receipt.tag} onChange={(event) => setReceipt({ ...receipt, tag: event.target.value as Tag })}>
                {tags.map((tag) => (
                  <option key={tag}>{tag}</option>
                ))}
              </Select>
            </FieldLabel>
            <FieldLabel label="Baby">
              <Select value={receipt.babyCategory} onChange={(event) => setReceipt({ ...receipt, babyCategory: event.target.value as BabyCategory | "" })}>
                <option value="">Not baby</option>
                {babyCategories.map((category) => (
                  <option key={category} value={category}>
                    Baby · {category}
                  </option>
                ))}
              </Select>
            </FieldLabel>
            {receipt.babyCategory && (
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={receipt.registryItem} onChange={(event) => setReceipt({ ...receipt, registryItem: event.target.checked })} className="rounded border-border" />
                Add to registry as purchased
              </label>
            )}
          </div>
          {duplicates.length > 0 && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
              Already in the ledger? {duplicates.slice(0, 3).map((item) => `${item.merchant} on ${item.date} (${currency(item.amount)})`).join(", ")}. If it&apos;s the same purchase, flag that transaction instead of saving this receipt.
            </p>
          )}
          <Button onClick={save} disabled={!receipt.amount}>
            Save receipt
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
