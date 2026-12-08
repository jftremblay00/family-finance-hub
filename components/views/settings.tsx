"use client";

import { Copy, Download, FileText, RefreshCw, Settings2, Upload } from "lucide-react";
import { useState } from "react";
import { appsScriptSource } from "@/lib/apps-script";
import { exportSheets, isAppsScriptExecUrl, rowsToCsv } from "@/lib/sheets";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input, Select } from "../ui/input";
import { PageIntro } from "../design-system";
import { FieldLabel, confirmAction } from "../shared";
import type { ViewProps } from "./types";

export type SyncInfo = {
  state: "off" | "pulling" | "ready" | "pushing" | "error";
  message: string;
  lastPulled: string;
  lastPushed: string;
  missingTabs: string[];
};

export function SettingsView({
  data,
  update,
  sync,
  onPull,
  onPush,
  onReset,
}: ViewProps & { sync: SyncInfo; onPull: (endpoint: string) => Promise<void>; onPush: (endpoint: string) => Promise<void>; onReset: () => void }) {
  const [endpoint, setEndpoint] = useState(data.settings.sheetsEndpoint);
  const [status, setStatus] = useState("");
  const direction = data.settings.carryOverBalance < 0 ? "jf" : "jade";

  async function run(action: "pull" | "push") {
    const trimmed = endpoint.trim();
    if (!isAppsScriptExecUrl(trimmed)) {
      setStatus("Use the deployed Google Apps Script web app URL ending in /exec.");
      return;
    }
    try {
      setStatus(action === "pull" ? "Pulling…" : "Sending…");
      await (action === "pull" ? onPull(trimmed) : onPush(trimmed));
      setStatus(action === "pull" ? "Pulled the latest data from Google Sheets." : "Sent to Google Sheets.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  function setOpening(nextDirection: string, amount: number) {
    const signed = nextDirection === "jf" ? -Math.abs(amount) : Math.abs(amount);
    update((current) => ({ ...current, settings: { ...current.settings, carryOverBalance: Number.isFinite(signed) ? signed : 0 } }), "Opening balance updated");
  }

  const sheets = exportSheets(data);

  function download(name: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageIntro eyebrow="Settings" title="Start date, sync and backups." description="Google Sheets is the shared copy, so JF and Jade see the same numbers. Each change is sent automatically once the sheet has been pulled on this device." />

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tracking</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FieldLabel label="Start date">
              <Input type="date" value={data.settings.startDate} onChange={(event) => event.target.value && update((current) => ({ ...current, settings: { ...current.settings, startDate: event.target.value } }), `Tracking starts ${event.target.value}`)} />
            </FieldLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              <FieldLabel label="Opening balance (before start)">
                <Select value={direction} onChange={(event) => setOpening(event.target.value, Math.abs(data.settings.carryOverBalance))}>
                  <option value="jade">Jade owes JF</option>
                  <option value="jf">JF owes Jade</option>
                </Select>
              </FieldLabel>
              <FieldLabel label="Amount">
                <Input type="number" min="0" step="0.01" value={Math.abs(data.settings.carryOverBalance) || ""} placeholder="0.00" onChange={(event) => setOpening(direction, Number(event.target.value || 0))} />
              </FieldLabel>
            </div>
            <p className="text-xs text-muted-foreground">Leave the opening balance at $0 if you were settled up on the start date.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Google Sheets</CardTitle>
            <p className="text-sm text-muted-foreground">
              {sync.message}
              {sync.lastPushed ? ` Last sent ${new Date(sync.lastPushed).toLocaleTimeString()}.` : ""}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="https://script.google.com/macros/s/…/exec" value={endpoint} onChange={(event) => setEndpoint(event.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void run("pull")}>
                <RefreshCw className="size-4" /> Pull from Sheets
              </Button>
              <Button variant="secondary" onClick={() => void run("push")}>
                <Upload className="size-4" /> Send to Sheets
              </Button>
            </div>
            {status && <p className="text-sm text-muted-foreground">{status}</p>}
            {sync.missingTabs.length > 0 && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                The sheet didn&apos;t return: {sync.missingTabs.join(", ")}. If they stay missing after a send, update the Apps Script below so it saves every tab.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Apps Script for the sheet</CardTitle>
          <p className="text-sm text-muted-foreground">
            This version saves every tab the app sends (including the new Transfers tab). In the Google Sheet: Extensions → Apps Script, replace the code with this, then Deploy → Manage deployments → Edit → New version. The /exec URL stays the same.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(appsScriptSource).then(() => setStatus("Apps Script copied."))}>
            <Copy className="size-4" /> Copy script
          </Button>
          <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 text-xs">{appsScriptSource}</pre>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Backups</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => download(`family-finance-hub-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json")}>
              <Download className="size-4" /> Download everything (JSON)
            </Button>
            {(Object.keys(sheets) as (keyof typeof sheets)[]).map((tab) => (
              <Button key={tab} variant="ghost" size="sm" onClick={() => download(`${String(tab).toLowerCase().replaceAll(" ", "-")}.csv`, rowsToCsv(sheets[tab] as Record<string, unknown>[]), "text/csv")}>
                <FileText className="size-4" /> {tab}
              </Button>
            ))}
          </div>
          <Button
            variant="danger"
            onClick={() => confirmAction("Clear all data on this device? The Google Sheet is not changed, and a pull brings it back.") && onReset()}
          >
            <Settings2 className="size-4" /> Clear this device
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
