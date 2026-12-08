"use client";

import { ArrowLeftRight, Check, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { currency, monthLabel, newId, todayIso } from "@/lib/format";
import { activeTransfers, balanceCopy, rentCreditFor, type MonthLedger } from "@/lib/settlement";
import type { AppData, Person } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { PageIntro, StatusBadge } from "../design-system";
import { EmptyState, FieldLabel, confirmAction } from "../shared";
import type { Update, ViewProps } from "./types";

/** Confirm or change the rent credit for one month. */
export function RentEditor({ data, update, month, line }: { data: AppData; update: Update; month: string; line?: MonthLedger }) {
  const credit = line?.rent ?? rentCreditFor(data, month);
  const [amount, setAmount] = useState("");

  function record(value: number, description: string) {
    update(
      (current) => ({
        ...current,
        rentLedger: [
          { id: newId("rent"), month, date: `${month}-01`, amount: value, description },
          ...current.rentLedger.filter((entry) => (entry.month || entry.date.slice(0, 7)) !== month),
        ],
      }),
      `Rent credit for ${monthLabel(month)} saved`,
    );
    setAmount("");
  }

  function clear() {
    update((current) => ({ ...current, rentLedger: current.rentLedger.filter((entry) => (entry.month || entry.date.slice(0, 7)) !== month) }), `Rent for ${monthLabel(month)} back to the schedule`);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle>Rent Jade covered · {monthLabel(month)}</CardTitle>
        <StatusBadge tone={credit.source === "recorded" ? "mint" : credit.source === "scheduled" ? "lavender" : "paper"}>{credit.source === "recorded" ? "Confirmed" : credit.source === "scheduled" ? "Scheduled" : "None"}</StatusBadge>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="money-figure text-2xl font-semibold">{currency(credit.amount)}</p>
        <p className="text-xs text-muted-foreground">{credit.scheduleNote ? `Schedule: ${credit.scheduleNote}.` : "No scheduled rent this month."} Only JF&apos;s share that Jade actually paid counts.</p>
        <div className="flex flex-wrap gap-2">
          {credit.source !== "recorded" && credit.amount > 0 && (
            <Button size="sm" onClick={() => record(credit.amount, "Jade paid JF's rent (schedule confirmed)")}>
              <Check className="size-4" /> Confirm {currency(credit.amount)}
            </Button>
          )}
          <Input className="h-8 w-32" type="number" step="0.01" min="0" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} />
          <Button size="sm" variant="secondary" disabled={amount === ""} onClick={() => record(Number(amount), "Jade paid JF's rent")}>
            Save amount
          </Button>
          {credit.source === "recorded" && (
            <Button size="sm" variant="ghost" onClick={clear}>
              Use schedule
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function SettleView({ data, ledger, update }: ViewProps) {
  const [form, setForm] = useState({ date: todayIso(), from: (ledger.balance >= 0 ? "Jade" : "JF") as Person, amount: "", notes: "" });
  const transfers = [...activeTransfers(data)].sort((a, b) => b.date.localeCompare(a.date));

  function addTransfer() {
    const amount = Math.abs(Number(form.amount));
    if (!amount || !form.date) return;
    update((current) => ({ ...current, transfers: [{ id: newId("transfer"), date: form.date, from: form.from, amount, notes: form.notes.trim() }, ...current.transfers] }), "Transfer recorded");
    setForm({ ...form, amount: "", notes: "" });
  }

  function settleUp() {
    setForm({ ...form, from: ledger.balance >= 0 ? "Jade" : "JF", amount: Math.abs(ledger.balance).toFixed(2), notes: "Settle up" });
  }

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Settle up" title={balanceCopy(ledger.balance)} description="Rent Jade covered for JF and money sent between you. Transfers move the balance but never count as spending." />

      <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Record a transfer</CardTitle>
            <p className="text-sm text-muted-foreground">An e-Transfer or cash between JF and Jade.</p>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Date">
              <Input type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
            </FieldLabel>
            <FieldLabel label="Direction">
              <Select value={form.from} onChange={(event) => setForm({ ...form, from: event.target.value as Person })}>
                <option value="Jade">Jade → JF</option>
                <option value="JF">JF → Jade</option>
              </Select>
            </FieldLabel>
            <FieldLabel label="Amount">
              <Input type="number" min="0" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
            </FieldLabel>
            <FieldLabel label="Note">
              <Input value={form.notes} placeholder="e-Transfer" onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </FieldLabel>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button onClick={addTransfer}>
                <Plus className="size-4" /> Save transfer
              </Button>
              {Math.abs(ledger.balance) >= 0.01 && (
                <Button variant="secondary" onClick={settleUp}>
                  <ArrowLeftRight className="size-4" /> Fill in full settlement ({currency(Math.abs(ledger.balance))})
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transfers</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {transfers.map((transfer) => (
              <div key={transfer.id} className="flex items-center justify-between gap-3 border-b border-border/70 py-3 last:border-b-0">
                <div>
                  <p className="text-sm font-semibold">{transfer.from === "Jade" ? "Jade → JF" : "JF → Jade"}</p>
                  <p className="text-xs text-muted-foreground">
                    {transfer.date}
                    {transfer.notes ? ` · ${transfer.notes}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="money-figure text-sm font-semibold">{currency(transfer.amount)}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete transfer"
                    onClick={() => confirmAction("Delete this transfer?") && update((current) => ({ ...current, transfers: current.transfers.filter((item) => item.id !== transfer.id) }), "Transfer deleted")}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
            {!transfers.length && <EmptyState title="No transfers yet" detail="Record one whenever money moves between you to settle up." />}
          </CardContent>
        </Card>
      </section>

      <section>
        <Card>
          <CardHeader>
            <CardTitle>Rent Jade covered, by month</CardTitle>
            <p className="text-sm text-muted-foreground">Pre-filled from the schedule ($1,300 Feb–Mar, $850 to June 15, June prorated to $1,075, $1,300 after). Confirm each month or enter what she actually paid.</p>
          </CardHeader>
          <CardContent className="pt-0">
            {[...ledger.months].reverse().map((line) => (
              <RentRow key={line.month} line={line} update={update} />
            ))}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function RentRow({ line, update }: { line: MonthLedger; update: Update }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(String(line.rent.amount));
  const month = line.month;

  function save(value: number) {
    update(
      (current) => ({
        ...current,
        rentLedger: [{ id: newId("rent"), month, date: `${month}-01`, amount: value, description: "Jade paid JF's rent" }, ...current.rentLedger.filter((entry) => (entry.month || entry.date.slice(0, 7)) !== month)],
      }),
      `Rent credit for ${monthLabel(month)} saved`,
    );
    setEditing(false);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 py-3 last:border-b-0">
      <div>
        <p className="text-sm font-semibold">{monthLabel(month)}</p>
        <p className="text-xs text-muted-foreground">
          Jade&apos;s shared portion {currency(line.jadeSharedPortion)} vs rent {currency(line.rent.amount)}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {editing ? (
          <>
            <Input className="h-8 w-28" type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
            <Button size="sm" onClick={() => save(Number(amount || 0))}>
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <>
            <span className="money-figure text-sm font-semibold">{currency(line.rent.amount)}</span>
            <StatusBadge tone={line.rent.source === "recorded" ? "mint" : line.rent.source === "scheduled" ? "lavender" : "paper"}>{line.rent.source === "recorded" ? "Confirmed" : line.rent.source === "scheduled" ? "Scheduled" : "None"}</StatusBadge>
            {line.rent.source === "scheduled" && (
              <Button size="sm" variant="secondary" onClick={() => save(line.rent.amount)}>
                Confirm
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Edit
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
