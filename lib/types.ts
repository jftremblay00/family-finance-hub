export type Person = "JF" | "Jade";

/** How a transaction counts in the settlement. Baby is a separate flag (babyCategory), not a category. */
export type Category = "Shared" | "JF Personal" | "Jade Personal" | "Payment" | "Review";

export type Tag =
  | "Grocery"
  | "Restaurant"
  | "Coffee"
  | "Home"
  | "Costco"
  | "IKEA"
  | "Travel"
  | "Insurance"
  | "Subscription"
  | "Baby"
  | "Medical"
  | "Other";

export type BabyCategory =
  | "Furniture"
  | "Transportation"
  | "Feeding"
  | "Diapers"
  | "Clothing"
  | "Health"
  | "Toys"
  | "Safety"
  | "Other";

export type RegistryStatus = "Needed" | "Purchased" | "Gifted";
export type SourceType = "statement" | "receipt" | "manual";
export type PaymentMethod =
  | "Cash JF"
  | "Cash Jade"
  | "Mastercard JF"
  | "Mastercard Jade"
  | "Jade Personal Credit Card"
  | "JF Visa Personal"
  | "Other";

/** Why a transaction has its current category. */
export type ClassifiedBy = "jade-card" | "rule" | "type-rule" | "manual" | "unmatched" | "payment" | "migration";

export type Project = {
  id: string;
  name: string;
  type: "Trip" | "Project";
  notes: string;
  createdAt: string;
};

export type Transaction = {
  id: string;
  date: string;
  merchant: string;
  amount: number;
  /** Who made the purchase (whose physical card, or who paid cash). */
  cardholder: Person;
  /** Who ultimately paid. JF pays the whole Mastercard bill, so both Mastercard cards are paid by JF. */
  paidBy: Person;
  paymentMethod: PaymentMethod;
  statementMonth: string;
  category: Category;
  tag: Tag;
  /** Non-empty when this is a baby purchase. Baby spending is counted from these flags only. */
  babyCategory: BabyCategory | "";
  classifiedBy: ClassifiedBy;
  /** Why it is in review, or which rule classified it. */
  reviewReason: string;
  notes: string;
  projectId: string;
  sourceType: SourceType;
  sourceId: string;
  deletedAt: string;
};

export type Rule = {
  id: string;
  /** One or more merchant names separated by "|". Matched on whole words, ignoring punctuation. */
  merchantPattern: string;
  category: Category;
  tag: Tag;
  autoApply: boolean;
};

/** Rent Jade actually paid on JF's behalf. */
export type RentEntry = {
  id: string;
  /** Rent month this credit covers (YYYY-MM). */
  month: string;
  date: string;
  amount: number;
  description: string;
};

/** Money moved between JF and Jade to settle up. Never counted as an expense. */
export type Transfer = {
  id: string;
  date: string;
  from: Person;
  amount: number;
  notes: string;
};

export type RegistryItem = {
  id: string;
  item: string;
  category: BabyCategory;
  status: RegistryStatus;
  estimatedCost: number;
  notes: string;
  /** The transaction that paid for this item, if any. Its amount is counted once, in baby spending. */
  transactionId: string;
};

export type ImportHistory = {
  id: string;
  sourceId: string;
  statementName: string;
  statementPeriod: string;
  fileName: string;
  importedAt: string;
  statementMonth: string;
  transactions: number;
  reviewItems: number;
};

export type AppData = {
  settings: {
    startDate: string;
    /** Opening balance before the start date. Positive = Jade owes JF. */
    carryOverBalance: number;
    sheetsEndpoint: string;
    /** Months marked as reviewed and closed (YYYY-MM). */
    closedMonths: string[];
  };
  transactions: Transaction[];
  rules: Rule[];
  rentLedger: RentEntry[];
  transfers: Transfer[];
  registry: RegistryItem[];
  projects: Project[];
  imports: ImportHistory[];
};
