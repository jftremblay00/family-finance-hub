import type { AppData, BabyCategory, Category, PaymentMethod, Person, RegistryStatus, Rule, Tag } from "./types";

export const categories: Category[] = ["Shared", "JF Personal", "Jade Personal", "Review", "Payment"];
export const tags: Tag[] = ["Grocery", "Restaurant", "Coffee", "Home", "Costco", "IKEA", "Travel", "Insurance", "Subscription", "Baby", "Medical", "Other"];
export const paymentMethods: PaymentMethod[] = ["Mastercard JF", "Mastercard Jade", "Cash JF", "Cash Jade", "JF Visa Personal", "Jade Personal Credit Card", "Other"];
export const babyCategories: BabyCategory[] = ["Furniture", "Transportation", "Feeding", "Diapers", "Clothing", "Health", "Toys", "Safety", "Other"];
export const registryStatuses: RegistryStatus[] = ["Needed", "Purchased", "Gifted"];
export const people: Person[] = ["JF", "Jade"];

export const DEFAULT_START_DATE = "2026-02-28";

/**
 * Rent JF owed each month that Jade covered on his behalf (JF's share only).
 * Each entry applies from its month until the next entry. A month with a recorded
 * rent entry uses the recorded amount instead.
 */
export const rentSchedule: { from: string; amount: number; note: string }[] = [
  { from: "2026-02", amount: 1300, note: "$1,300 per month (February–March)" },
  { from: "2026-04", amount: 850, note: "$850 per month (April – June 15)" },
  { from: "2026-06", amount: 1075, note: "June prorated: $425 at $850 to June 15 + $650 at $1,300 after" },
  { from: "2026-07", amount: 1300, note: "$1,300 per month after June 15" },
];

type DefaultRule = [id: string, pattern: string, category: Category, tag: Tag];

/** Merchant rules for JF's card. Jade's card is always shared and skips these. */
const defaultRuleList: DefaultRule[] = [
  ["default-bcaa", "BCAA", "Shared", "Insurance"],
  ["default-hectors", "HECTOR'S|HECTORS|HECTOR S", "Shared", "Grocery"],
  ["default-save-on", "SAVE ON FOODS|SAVE ON|SAVEON|SAVEONFOODS", "Shared", "Grocery"],
  ["default-costco", "COSTCO", "Shared", "Costco"],
  ["default-nesters", "NESTERS", "Shared", "Grocery"],
  ["default-ikea", "IKEA", "Shared", "IKEA"],
  ["default-home-depot", "HOME DEPOT|HOMEDEPOT", "Shared", "Home"],
  ["default-canadian-tire", "CANADIAN TIRE|CDN TIRE", "Shared", "Home"],
  ["default-walmart", "WALMART|WAL MART", "Shared", "Grocery"],
  ["default-london-drugs", "LONDON DRUGS", "Shared", "Medical"],
  ["default-air-canada", "AIR CANADA|AIR CAN|AIRCANADA", "Shared", "Travel"],
  ["default-sunflower-bakery", "SUNFLOWER BAKERY|SUNFLOWER BAKE|SUNFLOWER BAK", "Shared", "Restaurant"],
  ["default-google-one", "GOOGLE ONE|GOOGLE STORAGE", "JF Personal", "Subscription"],
  ["default-spotify", "SPOTIFY", "JF Personal", "Subscription"],
  ["default-telus", "TELUS", "JF Personal", "Subscription"],
  ["default-claude", "CLAUDE AI|CLAUDE SUBSCRIPTION|ANTHROPIC", "JF Personal", "Subscription"],
  ["default-adobe", "ADOBE", "JF Personal", "Subscription"],
  ["default-equifax", "EQUIFAX", "JF Personal", "Subscription"],
  ["default-transunion", "TRANSUNION|TRANS UNION", "JF Personal", "Subscription"],
  ["default-amazon-prime", "AMAZON PRIME|AMZN PRIME|PRIME MEMBERSHIP|PRIME MEMBER", "JF Personal", "Subscription"],
  ["default-uber-one", "UBER ONE|UBERONE", "JF Personal", "Subscription"],
];

export const defaultRules: Rule[] = defaultRuleList.map(([id, merchantPattern, category, tag]) => ({
  id,
  merchantPattern,
  category,
  tag,
  autoApply: true,
}));

export function isDefaultRule(rule: Pick<Rule, "id">) {
  return rule.id.startsWith("default-");
}

export const initialData: AppData = {
  settings: {
    startDate: DEFAULT_START_DATE,
    carryOverBalance: 0,
    sheetsEndpoint: "",
    closedMonths: [],
  },
  transactions: [],
  rules: defaultRules,
  rentLedger: [],
  transfers: [],
  registry: [],
  projects: [],
  imports: [],
};
