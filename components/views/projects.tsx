"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { effectiveCategory } from "@/lib/classify";
import { currency, newId } from "@/lib/format";
import { activeTransactions } from "@/lib/settlement";
import type { Project } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { ActivityRow, PageIntro } from "../design-system";
import { EmptyState, confirmAction } from "../shared";
import type { ViewProps } from "./types";

export function ProjectsView({ data, update, go }: ViewProps) {
  const [form, setForm] = useState({ name: "", type: "Trip" as Project["type"], notes: "" });
  const transactions = activeTransactions(data);

  function addProject() {
    if (!form.name.trim()) return;
    const project: Project = { id: newId("project"), name: form.name.trim(), type: form.type, notes: form.notes.trim(), createdAt: new Date().toISOString() };
    update((current) => ({ ...current, projects: [project, ...current.projects] }), "Project added");
    setForm({ name: "", type: "Trip", notes: "" });
  }

  function deleteProject(project: Project) {
    if (!confirmAction(`Delete ${project.name}? Its transactions stay, without the project.`)) return;
    update(
      (current) => ({
        ...current,
        projects: current.projects.filter((item) => item.id !== project.id),
        transactions: current.transactions.map((transaction) => (transaction.projectId === project.id ? { ...transaction, projectId: "" } : transaction)),
      }),
      "Project deleted",
    );
  }

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Trips & projects" title="Group spending by trip or project." description="Assign transactions from the Transactions screen. Projects don't change the split." />
      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-2 sm:pt-6 lg:grid-cols-[1fr_160px_1fr_auto]">
          <Input placeholder="Name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <Select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as Project["type"] })}>
            <option>Trip</option>
            <option>Project</option>
          </Select>
          <Input placeholder="Note" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          <Button onClick={addProject}>
            <Plus className="size-4" /> Add
          </Button>
        </CardContent>
      </Card>
      <div className="grid gap-3 lg:grid-cols-2">
        {data.projects.map((project) => {
          const items = transactions.filter((transaction) => transaction.projectId === project.id && effectiveCategory(transaction) !== "Payment");
          const total = items.reduce((sum, transaction) => sum + transaction.amount, 0);
          const shared = items.filter((transaction) => effectiveCategory(transaction) === "Shared").reduce((sum, transaction) => sum + transaction.amount, 0);
          return (
            <Card key={project.id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle>{project.name}</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {project.type} · {items.length} transactions · {currency(shared)} shared
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Delete project" onClick={() => deleteProject(project)}>
                  <Trash2 className="size-4" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="money-figure text-2xl font-semibold">{currency(total)}</p>
                {project.notes && <p className="text-sm text-muted-foreground">{project.notes}</p>}
                <div>
                  {items.slice(0, 6).map((transaction) => (
                    <ActivityRow key={transaction.id} title={transaction.merchant} meta={`${transaction.date} · ${effectiveCategory(transaction)}`} amount={currency(transaction.amount)} />
                  ))}
                </div>
                {!items.length && (
                  <Button variant="secondary" size="sm" onClick={() => go("transactions")}>
                    Assign transactions
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {!data.projects.length && <EmptyState title="No trips or projects yet" detail="Create one for a vacation, renovation or big purchase." />}
    </div>
  );
}
