"use client";

import { AlertCircle, ArrowLeftRight, CalendarCheck, Home as HomeIcon, Scale, Upload, Users } from "lucide-react";
import { currency, monthLabel, monthOf, shortMonthLabel, todayIso } from "@/lib/format";
import { balanceCopy } from "@/lib/settlement";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { InsightCard, MetricCard, PageIntro, SectionHeader, StatusBadge } from "../design-system";
import { MathRow } from "../shared";
import { MonthTable } from "./months";
import type { ViewProps } from "./types";

export function HomeView({ data, ledger, go }: ViewProps) {
  const { totals, months } = ledger;
  const currentMonth = monthOf(todayIso());
  const thisMonth = months.find((line) => line.month === currentMonth) ?? months.at(-1);
  const transfersNet = totals.transfersJadeToJF - totals.transfersJFToJade;
  const steps = nextSteps(ledger, currentMonth);

  return (
    <div className="space-y-7">
      <PageIntro
        eyebrow={`Since ${data.settings.startDate}`}
        title={balanceCopy(ledger.balance)}
        description={
          totals.reviewCount
            ? `${totals.reviewCount} charge${totals.reviewCount === 1 ? "" : "s"} (${currency(totals.reviewAmount)}) still in review aren't counted yet, so this can still move.`
            : "Every imported charge is classified. This is the running balance after rent and transfers."
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => go("import")}>
              <Upload className="size-4" /> Import statement
            </Button>
            <Button onClick={() => go("settle")}>
              <ArrowLeftRight className="size-4" /> Record transfer
            </Button>
          </div>
        }
      />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Jade's shared portion" value={currency(totals.jadeSharedPortion)} detail={`Half of ${currency(totals.sharedTotal)} shared`} tone="ink" icon={<Users className="size-4" />} />
        <MetricCard label="Rent Jade covered" value={currency(totals.rent)} detail="JF's share only" tone="mint" icon={<HomeIcon className="size-4" />} />
        <MetricCard label="Settlement transfers" value={currency(Math.abs(transfersNet))} detail={transfersNet === 0 ? "None recorded" : transfersNet > 0 ? "Net from Jade to JF" : "Net from JF to Jade"} tone="paper" icon={<ArrowLeftRight className="size-4" />} />
        <MetricCard
          label="Needs review"
          value={String(totals.reviewCount)}
          detail={totals.reviewCount ? `${currency(totals.reviewAmount)} not counted yet` : "All clear"}
          tone={totals.reviewCount ? "lavender" : "mint"}
          icon={<AlertCircle className="size-4" />}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <InsightCard title="How the balance adds up" actionLabel="Month by month" onAction={() => go("months")}>
          <div>
            {ledger.openingBalance !== 0 && <MathRow label="Opening balance before start date" value={ledger.openingBalance} />}
            <MathRow label="Jade's shared portion" hint="Half of shared charges on both cards" value={totals.jadeSharedPortion} sign="+" />
            {totals.jadePersonalPaidByJF !== 0 && <MathRow label="Jade personal charges JF paid" value={totals.jadePersonalPaidByJF} sign="+" />}
            {totals.jfPersonalPaidByJade !== 0 && <MathRow label="JF personal charges Jade paid" value={totals.jfPersonalPaidByJade} sign="−" />}
            <MathRow label="JF's rent paid by Jade" value={totals.rent} sign="−" />
            <MathRow label="Transfers from Jade to JF" value={totals.transfersJadeToJF} sign="−" />
            <MathRow label="Transfers from JF to Jade" value={totals.transfersJFToJade} sign="+" />
            <div className="mt-2 flex items-center justify-between gap-4 border-t border-border/70 pt-3 text-base font-semibold">
              <span>Balance</span>
              <span className="money-figure">{balanceCopy(ledger.balance)}</span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Positive means Jade owes JF. Transfers are never counted as spending.</p>
          </div>
        </InsightCard>

        <div className="space-y-4">
          <InsightCard title="Next steps">
            <div className="space-y-2">
              {steps.map((step) => (
                <button
                  key={step.label}
                  onClick={() => go(step.tab, step.month)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/30 px-3 py-2.5 text-left text-sm hover:bg-muted"
                >
                  <span>{step.label}</span>
                  <StatusBadge tone={step.tone}>{step.badge}</StatusBadge>
                </button>
              ))}
              {!steps.length && (
                <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2.5 text-sm">
                  <CalendarCheck className="size-4" /> Everything up to date.
                </div>
              )}
            </div>
          </InsightCard>
          {thisMonth && (
            <InsightCard title={`${monthLabel(thisMonth.month)} so far`} actionLabel="Open" onAction={() => go("months", thisMonth.month)}>
              <div>
                <MathRow label="Shared spending" value={thisMonth.sharedTotal} />
                <MathRow label="JF personal" value={thisMonth.jfPersonal} />
                <MathRow label="Jade personal" value={thisMonth.jadePersonal} />
                <MathRow label="Baby" value={thisMonth.baby} />
                <MathRow label="Rent credit" value={thisMonth.rent.amount} hint={thisMonth.rent.source === "scheduled" ? "From the schedule, not confirmed" : undefined} />
              </div>
            </InsightCard>
          )}
        </div>
      </section>

      <section>
        <SectionHeader title="Month by month" description="Jade's shared portion next to the rent she covered, with the running balance." actionLabel="All months" onAction={() => go("months")} />
        <MonthTable ledger={ledger} limit={6} onOpen={(month) => go("months", month)} />
      </section>

      <section>
        <SectionHeader title="Personal spending" description="Shown for reference. Only charges one person paid for the other change the balance." actionLabel="Transactions" onAction={() => go("transactions")} />
        <div className="grid gap-3 sm:grid-cols-2">
          {(["JF", "Jade"] as const).map((person) => (
            <Card key={person}>
              <CardContent className="pt-5 sm:pt-6">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">{person} personal</p>
                <p className="money-figure mt-2 text-3xl font-semibold">{currency(person === "JF" ? totals.jfPersonal : totals.jadePersonal)}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {thisMonth ? `${currency(person === "JF" ? thisMonth.jfPersonal : thisMonth.jadePersonal)} in ${shortMonthLabel(thisMonth.month)}` : ""}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <MetricCard label="Baby spending" value={currency(totals.baby)} detail="Since start date, counted once" tone="coral" />
        <MetricCard label="Registry" value={`${data.registry.filter((item) => item.status !== "Needed").length}/${data.registry.length}`} detail="Purchased or gifted" tone="paper" icon={<Scale className="size-4" />} />
      </section>
    </div>
  );
}

type Step = { label: string; badge: string; tone: "lavender" | "coral" | "paper" | "mint"; tab: "review" | "import" | "settle" | "months"; month?: string };

function nextSteps(ledger: ViewProps["ledger"], currentMonth: string): Step[] {
  const steps: Step[] = [];
  if (ledger.totals.reviewCount) steps.push({ label: `Classify ${ledger.totals.reviewCount} charge${ledger.totals.reviewCount === 1 ? "" : "s"} in review`, badge: "Review", tone: "lavender", tab: "review" });
  const pastMonths = ledger.months.filter((line) => line.month < currentMonth);
  const missingStatements = pastMonths.filter((line) => !line.statements.length && line.transactionCount === 0);
  if (missingStatements.length) steps.push({ label: `No card charges yet for ${missingStatements.map((line) => shortMonthLabel(line.month)).join(", ")}`, badge: "Import", tone: "coral", tab: "import" });
  const scheduled = ledger.months.filter((line) => line.rent.source === "scheduled");
  if (scheduled.length) steps.push({ label: `Confirm rent Jade covered for ${scheduled.length} month${scheduled.length === 1 ? "" : "s"}`, badge: "Rent", tone: "paper", tab: "settle" });
  const open = pastMonths.find((line) => !line.closed);
  if (open) steps.push({ label: `Close ${monthLabel(open.month)} once it's checked`, badge: "Month", tone: "mint", tab: "months", month: open.month });
  return steps;
}
