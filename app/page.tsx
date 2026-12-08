"use client";

import {
  ArrowLeftRight,
  Baby,
  CalendarRange,
  Camera,
  Check,
  CreditCard,
  FolderKanban,
  Home,
  ListChecks,
  Menu,
  Moon,
  Settings,
  Sun,
  Upload,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/utils";
import { BabyView } from "@/components/views/baby";
import { HomeView } from "@/components/views/home";
import { ImportView } from "@/components/views/import";
import { MonthsView } from "@/components/views/months";
import { ProjectsView } from "@/components/views/projects";
import { ReviewView } from "@/components/views/review";
import { RulesView } from "@/components/views/rules";
import { ScanView } from "@/components/views/scan";
import { SettingsView, type SyncInfo } from "@/components/views/settings";
import { SettleView } from "@/components/views/settle";
import { TransactionsView } from "@/components/views/transactions";
import type { Tab, Update } from "@/components/views/types";
import { initialData } from "@/lib/data";
import { balanceCopy, buildLedger } from "@/lib/settlement";
import { mergeWorkbookIntoData, pullSheets, pushSheets } from "@/lib/sheets";
import { loadData, resetData, saveData } from "@/lib/storage";
import type { AppData } from "@/lib/types";

type NavItem = { id: Tab; label: string; icon: typeof Home };

const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { id: "home", label: "Home", icon: Home },
      { id: "months", label: "Months", icon: CalendarRange },
    ],
  },
  {
    title: "Money",
    items: [
      { id: "transactions", label: "Transactions", icon: CreditCard },
      { id: "review", label: "Review", icon: Check },
      { id: "settle", label: "Rent & transfers", icon: ArrowLeftRight },
    ],
  },
  {
    title: "Family",
    items: [
      { id: "baby", label: "Baby & registry", icon: Baby },
      { id: "projects", label: "Trips & projects", icon: FolderKanban },
    ],
  },
  {
    title: "Add",
    items: [
      { id: "import", label: "Import statement", icon: Upload },
      { id: "scan", label: "Scan receipt", icon: Camera },
    ],
  },
  {
    title: "Setup",
    items: [
      { id: "rules", label: "Rules", icon: ListChecks },
      { id: "settings", label: "Settings & sync", icon: Settings },
    ],
  },
];

const mobileNav: NavItem[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "months", label: "Months", icon: CalendarRange },
  { id: "review", label: "Review", icon: Check },
  { id: "import", label: "Import", icon: Upload },
];

const initialSync: SyncInfo = { state: "off", message: "Not connected to Google Sheets.", lastPulled: "", lastPushed: "", missingTabs: [] };

export default function FamilyFinanceHub() {
  const [data, setData] = useState<AppData | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [month, setMonth] = useState("");
  const [dark, setDark] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [sync, setSync] = useState<SyncInfo>(initialSync);
  const dirty = useRef(false);

  // Load after mount so the server render and the first client render match.
  useEffect(() => {
    const loaded = loadData();
    setData(loaded);
    setDark(window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
    const endpoint = loaded.settings.sheetsEndpoint;
    if (!endpoint) return;
    setSync((current) => ({ ...current, state: "pulling", message: "Pulling the latest from Google Sheets…" }));
    pullSheets(endpoint)
      .then((workbook) => {
        const merged = mergeWorkbookIntoData(loaded, workbook, endpoint);
        dirty.current = false;
        setData(merged.data);
        setSync({ state: "ready", message: "Up to date with Google Sheets. Changes are sent automatically.", lastPulled: new Date().toISOString(), lastPushed: "", missingTabs: merged.missingTabs });
      })
      .catch(() => setSync((current) => ({ ...current, state: "error", message: "Couldn't reach Google Sheets. Changes stay on this device until you pull and sync again." })));
  }, []);

  useEffect(() => {
    if (data) saveData(data);
  }, [data]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Send changes to the sheet a moment after they happen, but only once this device has pulled.
  useEffect(() => {
    if (!data || !dirty.current || sync.state !== "ready" || !data.settings.sheetsEndpoint) return;
    const timer = window.setTimeout(() => {
      dirty.current = false;
      pushSheets(data.settings.sheetsEndpoint, data)
        .then(() => setSync((current) => ({ ...current, lastPushed: new Date().toISOString() })))
        .catch(() => setSync((current) => ({ ...current, state: "error", message: "A change couldn't be sent to Google Sheets. Use Send to Sheets to retry." })));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [data, sync.state]);

  const update: Update = useCallback((next, message = "Saved") => {
    dirty.current = true;
    setData((current) => {
      const base = current ?? initialData;
      return typeof next === "function" ? next(base) : next;
    });
    setToast(message);
  }, []);

  const ledger = useMemo(() => (data ? buildLedger(data) : null), [data]);

  const go = useCallback((next: Tab, nextMonth?: string) => {
    setTab(next);
    if (next === "months") setMonth(nextMonth ?? "");
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  async function pull(endpoint: string) {
    const workbook = await pullSheets(endpoint);
    const merged = mergeWorkbookIntoData(data ?? initialData, workbook, endpoint);
    dirty.current = false;
    setData(merged.data);
    setSync({ state: "ready", message: "Up to date with Google Sheets. Changes are sent automatically.", lastPulled: new Date().toISOString(), lastPushed: sync.lastPushed, missingTabs: merged.missingTabs });
  }

  async function push(endpoint: string) {
    if (!data) return;
    if (sync.state !== "ready" && !window.confirm("This device hasn't pulled from the sheet yet. Sending now replaces what's in the sheet with this device's data. Continue?")) throw new Error("Not sent.");
    const next = { ...data, settings: { ...data.settings, sheetsEndpoint: endpoint } };
    dirty.current = false;
    setData(next);
    await pushSheets(endpoint, next);
    setSync((current) => ({ ...current, state: "ready", message: "Sent to Google Sheets. Changes are sent automatically.", lastPushed: new Date().toISOString() }));
  }

  if (!data || !ledger) {
    return <main className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading…</main>;
  }

  const reviewCount = ledger.totals.reviewCount;
  const props = { data, ledger, update, go };

  return (
    <main className="min-h-screen pb-24 md:pb-0">
      <div className="mx-auto flex w-full max-w-7xl gap-6 px-4 py-4 sm:px-6 md:py-7">
        <aside className="sticky top-7 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 overflow-y-auto rounded-lg border border-border/80 bg-card/80 p-3 shadow-soft backdrop-blur-xl md:block">
          <button onClick={() => go("home")} className="w-full rounded-lg bg-primary p-3 text-left text-primary-foreground">
            <p className="text-xs uppercase tracking-[0.12em] text-primary-foreground/70">Balance</p>
            <p className="money-figure mt-1 text-sm font-semibold">{balanceCopy(ledger.balance)}</p>
          </button>
          <Nav tab={tab} go={go} reviewCount={reviewCount} />
        </aside>

        <section className="min-w-0 flex-1">
          <header className="mb-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">JF and Jade</p>
              <h1 className="text-xl font-semibold tracking-[-0.035em] sm:text-2xl">Family Finance Hub</h1>
            </div>
            <div className="flex items-center gap-2">
              <SyncDot sync={sync} onClick={() => go("settings")} />
              <Button variant="secondary" size="icon" onClick={() => setDark((value) => !value)} aria-label="Toggle dark mode">
                {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </Button>
            </div>
          </header>

          {tab === "home" && <HomeView {...props} />}
          {tab === "months" && <MonthsView {...props} month={month} setMonth={setMonth} />}
          {tab === "transactions" && <TransactionsView {...props} />}
          {tab === "review" && <ReviewView {...props} />}
          {tab === "settle" && <SettleView {...props} />}
          {tab === "baby" && <BabyView {...props} />}
          {tab === "projects" && <ProjectsView {...props} />}
          {tab === "import" && <ImportView {...props} />}
          {tab === "scan" && <ScanView {...props} />}
          {tab === "rules" && <RulesView {...props} />}
          {tab === "settings" && (
            <SettingsView
              {...props}
              sync={sync}
              onPull={pull}
              onPush={push}
              onReset={() => {
                resetData();
                dirty.current = false;
                setData(loadData());
                setSync(initialSync);
                setToast("This device was cleared");
              }}
            />
          )}
        </section>
      </div>

      {toast && (
        <div className="fixed inset-x-0 bottom-24 z-30 flex justify-center px-4 md:bottom-6">
          <div className="rounded-lg bg-foreground px-4 py-2 text-sm text-background shadow-panel">{toast}</div>
        </div>
      )}

      {menuOpen && (
        <div className="fixed inset-0 z-30 bg-background/70 backdrop-blur-sm md:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute inset-x-3 bottom-24 rounded-lg border border-border bg-card p-3 shadow-panel" onClick={(event) => event.stopPropagation()}>
            <Nav tab={tab} go={go} reviewCount={reviewCount} />
          </div>
        </div>
      )}

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-card/95 px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-panel backdrop-blur-xl md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 gap-1 rounded-lg bg-muted/45 p-1">
          {mobileNav.map((item) => (
            <MobileButton key={item.id} item={item} active={tab === item.id && !menuOpen} badge={item.id === "review" ? reviewCount : 0} onClick={() => go(item.id)} />
          ))}
          <MobileButton item={{ id: "home", label: menuOpen ? "Close" : "More", icon: menuOpen ? X : Menu }} active={menuOpen} onClick={() => setMenuOpen((value) => !value)} />
        </div>
      </nav>
    </main>
  );
}

function Nav({ tab, go, reviewCount }: { tab: Tab; go: (tab: Tab) => void; reviewCount: number }) {
  return (
    <nav className="mt-4 space-y-4">
      {navGroups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group.title}</p>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                  tab === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === "review" && reviewCount > 0 && <span className="rounded-md bg-lavender/25 px-1.5 text-xs text-foreground">{reviewCount}</span>}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function MobileButton({ item, active, badge = 0, onClick }: { item: NavItem; active: boolean; badge?: number; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      className={cn("relative flex h-14 flex-col items-center justify-center gap-1 rounded-md text-[11px] font-medium transition", active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}
    >
      <Icon className="size-5" />
      {item.label}
      {badge > 0 && <span className="absolute right-2 top-1.5 rounded-full bg-lavender px-1.5 text-[10px] leading-4 text-white">{badge}</span>}
    </button>
  );
}

function SyncDot({ sync, onClick }: { sync: SyncInfo; onClick: () => void }) {
  const label = sync.state === "ready" ? "Synced" : sync.state === "pulling" ? "Syncing…" : sync.state === "error" ? "Not synced" : "Local only";
  const color = sync.state === "ready" ? "bg-success" : sync.state === "error" ? "bg-warning" : sync.state === "pulling" ? "bg-lavender" : "bg-muted-foreground/50";
  return (
    <button onClick={onClick} className="flex h-10 items-center gap-2 rounded-lg border border-border/80 bg-card px-3 text-xs text-muted-foreground shadow-sm">
      <span className={cn("size-2 rounded-full", color)} />
      {label}
    </button>
  );
}
