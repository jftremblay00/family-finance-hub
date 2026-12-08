import type { Ledger } from "@/lib/settlement";
import type { AppData } from "@/lib/types";

export type Tab = "home" | "months" | "transactions" | "review" | "settle" | "baby" | "import" | "scan" | "projects" | "rules" | "settings";

export type Update = (next: AppData | ((current: AppData) => AppData), message?: string) => void;

export type ViewProps = {
  data: AppData;
  ledger: Ledger;
  update: Update;
  go: (tab: Tab, month?: string) => void;
};
