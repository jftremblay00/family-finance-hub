"use client";

import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import { categories, isDefaultRule, tags } from "@/lib/data";
import { createRule } from "@/lib/classify";
import { reapplyRules } from "@/lib/storage";
import type { Category, Rule, Tag } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { PageIntro, StatusBadge } from "../design-system";
import { FieldLabel, confirmAction } from "../shared";
import type { ViewProps } from "./types";

export function RulesView({ data, update }: ViewProps) {
  const [form, setForm] = useState({ pattern: "", category: "Shared" as Category, tag: "Other" as Tag });
  const custom = data.rules.filter((rule) => !isDefaultRule(rule));
  const defaults = data.rules.filter(isDefaultRule);

  function patch(id: string, change: Partial<Rule>) {
    update((current) => ({ ...current, rules: current.rules.map((rule) => (rule.id === id ? { ...rule, ...change } : rule)) }), "Rule updated");
  }

  function addRule() {
    if (!form.pattern.trim()) return;
    const rule = { ...createRule(form.pattern, form.category, form.tag), merchantPattern: form.pattern.trim().toUpperCase() };
    update((current) => ({ ...current, rules: [rule, ...current.rules] }), "Rule added");
    setForm({ ...form, pattern: "" });
  }

  function reapply() {
    const { changed } = reapplyRules(data);
    update((current) => reapplyRules(current).data, changed ? `Rules classified ${changed} charge(s) in review` : "No rule matched the charges in review");
  }

  return (
    <div className="space-y-6">
      <PageIntro
        eyebrow="Rules"
        title="How charges are classified."
        description="Jade's card is always shared 50/50. On JF's card: your own rules first, then the built-in merchant rules, then hotels and flights (shared), restaurants over $50 (shared), cafés and restaurants at $50 or less (review), unfamiliar travel and new merchants (review)."
        action={
          <Button variant="secondary" onClick={reapply}>
            <RefreshCw className="size-4" /> Re-apply to review queue
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Add a rule</CardTitle>
          <p className="text-sm text-muted-foreground">Whole words, punctuation ignored. Separate alternatives with |, e.g. SAVE ON FOODS|SAVEON. Use it to override a default, e.g. WALMART → JF Personal.</p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
          <FieldLabel label="Merchant">
            <Input value={form.pattern} onChange={(event) => setForm({ ...form, pattern: event.target.value })} />
          </FieldLabel>
          <FieldLabel label="Counts as">
            <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as Category })}>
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
          <Button onClick={addRule}>
            <Plus className="size-4" /> Add
          </Button>
        </CardContent>
      </Card>

      <RuleList title={`Your rules (${custom.length})`} rules={custom} patch={patch} onDelete={(rule) => confirmAction(`Delete the rule for ${rule.merchantPattern}?`) && update((current) => ({ ...current, rules: current.rules.filter((item) => item.id !== rule.id) }), "Rule deleted")} />
      <RuleList title="Built-in rules" rules={defaults} patch={patch} />
    </div>
  );
}

function RuleList({ title, rules, patch, onDelete }: { title: string; rules: Rule[]; patch: (id: string, change: Partial<Rule>) => void; onDelete?: (rule: Rule) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {rules.map((rule) => (
          <div key={rule.id} className="grid gap-2 border-b border-border/70 py-3 last:border-b-0 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-center">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{rule.merchantPattern.split("|").join(" · ")}</p>
              {!rule.autoApply && <StatusBadge>Off</StatusBadge>}
            </div>
            {onDelete ? (
              <Select value={rule.category} onChange={(event) => patch(rule.id, { category: event.target.value as Category })}>
                {categories
                  .filter((category) => category !== "Payment")
                  .map((category) => (
                    <option key={category}>{category}</option>
                  ))}
              </Select>
            ) : (
              <StatusBadge tone={rule.category === "Shared" ? "mint" : "coral"}>{rule.category}</StatusBadge>
            )}
            <span className="text-sm text-muted-foreground">{rule.tag}</span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={rule.autoApply} onChange={(event) => patch(rule.id, { autoApply: event.target.checked })} className="rounded border-border" />
                On
              </label>
              {onDelete && (
                <Button variant="ghost" size="icon" aria-label="Delete rule" onClick={() => onDelete(rule)}>
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
        {!rules.length && <p className="py-3 text-sm text-muted-foreground">None yet. Ticking “Remember merchant” in review adds one.</p>}
      </CardContent>
    </Card>
  );
}
