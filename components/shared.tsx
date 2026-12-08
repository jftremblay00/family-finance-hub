"use client";

import type { ReactNode } from "react";
import { babyCategories, categories, paymentMethods, tags } from "@/lib/data";
import { cardholderForMethod, effectiveCategory, isJadeCard, payerForMethod } from "@/lib/classify";
import { currency } from "@/lib/format";
import type { AppData, BabyCategory, Category, PaymentMethod, Tag, Transaction } from "@/lib/types";
import { Select } from "./ui/input";
import { cn } from "./ui/utils";
import { StatusBadge } from "./design-system";

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

export function FieldLabel({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cn("block space-y-1 text-xs font-medium uppercase tracking-[0.08em] text-muted-foreground", className)}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function MathRow({ label, value, sign, strong = false, muted = false, hint }: { label: string; value: number; sign?: "+" | "−"; strong?: boolean; muted?: boolean; hint?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-4 py-1.5 text-sm", strong && "border-t border-border/70 pt-3 text-base font-semibold", muted && "text-muted-foreground")}>
      <span className={cn(!strong && "text-muted-foreground")}>
        {label}
        {hint && <span className="block text-xs text-muted-foreground/80">{hint}</span>}
      </span>
      <span className="money-figure shrink-0 text-right">
        {sign && <span className="mr-1 text-muted-foreground">{sign}</span>}
        {currency(value)}
      </span>
    </div>
  );
}

export function CategoryBadge({ transaction }: { transaction: Transaction }) {
  const category = effectiveCategory(transaction);
  const tone = category === "Shared" ? "mint" : category === "Review" ? "lavender" : category === "Payment" ? "paper" : "coral";
  return <StatusBadge tone={tone}>{category}</StatusBadge>;
}

export function categoryPatch(category: Category): Partial<Transaction> {
  return { category, classifiedBy: "manual", reviewReason: category === "Review" ? "Sent to review by hand" : "Set by hand" };
}

export function methodPatch(paymentMethod: PaymentMethod, transaction: Pick<Transaction, "cardholder" | "paidBy" | "category">): Partial<Transaction> {
  const patch: Partial<Transaction> = {
    paymentMethod,
    cardholder: cardholderForMethod(paymentMethod, transaction.cardholder),
    paidBy: payerForMethod(paymentMethod, transaction.paidBy),
  };
  if (paymentMethod === "Mastercard Jade" && transaction.category !== "Payment") {
    return { ...patch, category: "Shared", classifiedBy: "jade-card", reviewReason: "Jade's card: always shared 50/50" };
  }
  return patch;
}

/** Inline editors used by the transaction list, month detail and review queue. */
export function TransactionEditors({
  transaction,
  data,
  patch,
  compact = false,
}: {
  transaction: Transaction;
  data: AppData;
  patch: (id: string, patch: Partial<Transaction>) => void;
  compact?: boolean;
}) {
  const jadeCard = isJadeCard(transaction);
  const statement = transaction.sourceType === "statement";
  return (
    <div className={cn("grid gap-2", compact ? "grid-cols-2" : "grid-cols-2 lg:grid-cols-4")}>
      <FieldLabel label="Counts as">
        {jadeCard && transaction.category !== "Payment" ? (
          <div className="flex h-10 items-center rounded-md border border-border/70 bg-muted/40 px-3 text-sm normal-case tracking-normal text-foreground">Shared · Jade&apos;s card</div>
        ) : (
          <Select value={transaction.category} onChange={(event) => patch(transaction.id, categoryPatch(event.target.value as Category))}>
            {categories.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </Select>
        )}
      </FieldLabel>
      <FieldLabel label={statement ? "Card" : "Paid with"}>
        <Select value={transaction.paymentMethod} onChange={(event) => patch(transaction.id, methodPatch(event.target.value as PaymentMethod, transaction))}>
          {(statement ? (["Mastercard JF", "Mastercard Jade"] as PaymentMethod[]) : paymentMethods).map((method) => (
            <option key={method}>{method}</option>
          ))}
        </Select>
      </FieldLabel>
      <FieldLabel label="Tag">
        <Select value={transaction.tag} onChange={(event) => patch(transaction.id, { tag: event.target.value as Tag })}>
          {tags.map((tag) => (
            <option key={tag}>{tag}</option>
          ))}
        </Select>
      </FieldLabel>
      <FieldLabel label="Baby">
        <Select value={transaction.babyCategory} onChange={(event) => patch(transaction.id, { babyCategory: event.target.value as BabyCategory | "" })}>
          <option value="">Not baby</option>
          {babyCategories.map((category) => (
            <option key={category} value={category}>
              Baby · {category}
            </option>
          ))}
        </Select>
      </FieldLabel>
      {!compact && (
        <FieldLabel label="Project" className="col-span-2 lg:col-span-1">
          <Select value={transaction.projectId} onChange={(event) => patch(transaction.id, { projectId: event.target.value })}>
            <option value="">No project</option>
            {data.projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
        </FieldLabel>
      )}
    </div>
  );
}

export function sourceLabel(data: AppData, transaction: Transaction) {
  if (transaction.sourceType === "statement") {
    const statement = data.imports.find((item) => item.sourceId === transaction.sourceId);
    return statement ? `Statement: ${statement.statementName}` : `Statement ${transaction.sourceId}`;
  }
  if (transaction.sourceType === "receipt") return "Scanned receipt";
  return "Added by hand";
}

export function confirmAction(message: string) {
  return typeof window === "undefined" ? false : window.confirm(message);
}
