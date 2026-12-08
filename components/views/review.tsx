"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { babyCategories, tags } from "@/lib/data";
import { createRule, effectiveCategory } from "@/lib/classify";
import { currency, monthLabel, monthOf } from "@/lib/format";
import { activeTransactions } from "@/lib/settlement";
import { reapplyRules } from "@/lib/storage";
import type { BabyCategory, Category, Tag, Transaction } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Select } from "../ui/input";
import { PageIntro, StatusBadge } from "../design-system";
import { EmptyState, sourceLabel } from "../shared";
import type { ViewProps } from "./types";

export function ReviewView({ data, update }: ViewProps) {
  const review = activeTransactions(data)
    .filter((transaction) => effectiveCategory(transaction) === "Review")
    .sort((a, b) => a.date.localeCompare(b.date));
  const byMonth = [...new Set(review.map((transaction) => monthOf(transaction.date)))];

  function classify(transaction: Transaction, category: Category, tag: Tag, babyCategory: BabyCategory | "", remember: boolean) {
    update((current) => {
      const rule = remember ? createRule(transaction.merchant, category, tag) : undefined;
      return {
        ...current,
        rules: rule ? [rule, ...current.rules] : current.rules,
        transactions: current.transactions.map((item) => (item.id === transaction.id ? { ...item, category, tag, babyCategory, classifiedBy: "manual" as const, reviewReason: "Set by hand" } : item)),
      };
    }, remember ? `Saved, and ${transaction.merchant.split(" ")[0]} will be ${category === "Payment" ? "a card payment" : category} from now on` : category === "Payment" ? "Marked as a card payment" : `Marked ${category}`);
  }

  function reapply() {
    const { changed } = reapplyRules(data);
    update((current) => reapplyRules(current).data, changed ? `Rules classified ${changed} charge(s)` : "No rule matched the charges in review");
  }

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Needs review"
        title={review.length ? `${review.length} charge${review.length === 1 ? "" : "s"} to classify.` : "Review queue is clear."}
        description="Charges here aren't counted in the balance until you choose. Cafés and restaurants at $50 or less, new merchants and unfamiliar travel land here."
        action={
          <Button variant="secondary" onClick={reapply}>
            <RefreshCw className="size-4" /> Re-apply rules
          </Button>
        }
      />
      {byMonth.map((month) => (
        <section key={month} className="space-y-3">
          <h2 className="text-sm font-semibold">{monthLabel(month)}</h2>
          {review
            .filter((transaction) => monthOf(transaction.date) === month)
            .map((transaction) => (
              <ReviewItem key={transaction.id} transaction={transaction} source={sourceLabel(data, transaction)} onClassify={classify} />
            ))}
        </section>
      ))}
      {!review.length && <EmptyState title="Nothing waiting" detail="New merchants from imports and receipts will show up here." />}
    </div>
  );
}

function ReviewItem({
  transaction,
  source,
  onClassify,
}: {
  transaction: Transaction;
  source: string;
  onClassify: (transaction: Transaction, category: Category, tag: Tag, babyCategory: BabyCategory | "", remember: boolean) => void;
}) {
  const [tag, setTag] = useState<Tag>(transaction.tag);
  const [babyCategory, setBabyCategory] = useState<BabyCategory | "">(transaction.babyCategory);
  const restaurantUnder50 = /\$50/.test(transaction.reviewReason);
  const [remember, setRemember] = useState(!restaurantUnder50 && transaction.classifiedBy !== "migration");

  return (
    <Card>
      <CardContent className="space-y-3 pt-4 sm:pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{transaction.merchant}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {transaction.date} · {transaction.cardholder}&apos;s {transaction.paymentMethod} · {source}
            </p>
            <div className="mt-2">
              <StatusBadge tone="lavender">{transaction.reviewReason || "Needs review"}</StatusBadge>
            </div>
          </div>
          <p className="money-figure shrink-0 text-lg font-semibold">{currency(transaction.amount)}</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
          <Select value={tag} onChange={(event) => setTag(event.target.value as Tag)}>
            {tags.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
          <Select value={babyCategory} onChange={(event) => setBabyCategory(event.target.value as BabyCategory | "")}>
            <option value="">Not baby</option>
            {babyCategories.map((item) => (
              <option key={item} value={item}>
                Baby · {item}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="rounded border-border" />
            Remember merchant
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button onClick={() => onClassify(transaction, "Shared", tag, babyCategory, remember)}>Shared</Button>
          <Button variant="secondary" onClick={() => onClassify(transaction, "JF Personal", tag, babyCategory, remember)}>
            JF personal
          </Button>
          <Button variant="secondary" onClick={() => onClassify(transaction, "Jade Personal", tag, babyCategory, remember)}>
            Jade personal
          </Button>
          <Button variant="ghost" className="border border-dashed border-border" onClick={() => onClassify(transaction, "Payment", "Other", "", remember)}>
            Card payment
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Card payment = JF paying the Mastercard bill. It isn&apos;t spending and doesn&apos;t change the balance.</p>
      </CardContent>
    </Card>
  );
}
