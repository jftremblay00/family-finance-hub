import type { Category, ClassifiedBy, PaymentMethod, Person, Rule, Tag, Transaction } from "./types";

export type Classification = {
  category: Category;
  tag: Tag;
  classifiedBy: ClassifiedBy;
  reviewReason: string;
};

type ClassifyInput = Pick<Transaction, "merchant" | "amount" | "paymentMethod">;

/** Uppercase words separated by single spaces, padded so whole-word matching is a substring check. */
export function normalizeMerchant(value: string) {
  const words = value
    .toUpperCase()
    .replace(/['’`]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  return ` ${words} `;
}

export function ruleMatches(rule: Pick<Rule, "merchantPattern">, merchant: string) {
  const normalized = normalizeMerchant(merchant);
  return rule.merchantPattern
    .split("|")
    .map((pattern) => normalizeMerchant(pattern))
    .some((pattern) => pattern.trim().length > 0 && normalized.includes(pattern));
}

/** Who pays for a charge in the end. JF pays the whole Mastercard bill, including Jade's card. */
export function payerForMethod(paymentMethod: PaymentMethod, fallback: Person = "JF"): Person {
  switch (paymentMethod) {
    case "Mastercard JF":
    case "Mastercard Jade":
    case "Cash JF":
    case "JF Visa Personal":
      return "JF";
    case "Cash Jade":
    case "Jade Personal Credit Card":
      return "Jade";
    default:
      return fallback;
  }
}

/** Whose card or cash made the purchase. */
export function cardholderForMethod(paymentMethod: PaymentMethod, fallback: Person = "JF"): Person {
  switch (paymentMethod) {
    case "Mastercard JF":
    case "Cash JF":
    case "JF Visa Personal":
      return "JF";
    case "Mastercard Jade":
    case "Cash Jade":
    case "Jade Personal Credit Card":
      return "Jade";
    default:
      return fallback;
  }
}

export function isJadeCard(transaction: Pick<Transaction, "paymentMethod">) {
  return transaction.paymentMethod === "Mastercard Jade";
}

export function payerOf(transaction: Pick<Transaction, "paymentMethod" | "paidBy">): Person {
  return payerForMethod(transaction.paymentMethod, transaction.paidBy);
}

/** Category used in the math. Charges on Jade's card are always shared 50/50 (except card payments). */
export function effectiveCategory(transaction: Pick<Transaction, "category" | "paymentMethod">): Category {
  if (transaction.category === "Payment") return "Payment";
  if (isJadeCard(transaction)) return "Shared";
  return transaction.category;
}

const RESTAURANT_WORDS = [
  "RESTAURANT", "RESTAURANTS", "CAFE", "CAFFE", "COFFEE", "ESPRESSO", "BAKERY", "BAKE SHOP", "BAKEHOUSE", "PATISSERIE", "BOULANGERIE",
  "BISTRO", "BRASSERIE", "GRILL", "DINER", "EATERY", "KITCHEN", "PUB", "TAVERN", "TAPROOM", "BREWING", "BREWERY", "IZAKAYA",
  "SUSHI", "RAMEN", "PHO", "PIZZA", "PIZZERIA", "TACO", "TAQUERIA", "BURGER", "BURGERS", "NOODLE", "NOODLES", "DUMPLING",
  "THAI", "INDIAN CUISINE", "CUISINE", "STEAKHOUSE", "DONUT", "DONUTS", "BAGEL", "CREPERIE", "GELATO",
  "STARBUCKS", "TIM HORTONS", "TIMHORTONS", "BLENZ", "JJ BEAN", "WAVES COFFEE", "BREKA", "MCDONALDS", "MCDONALD S", "A W",
  "WENDYS", "BURGER KING", "SUBWAY", "DAIRY QUEEN", "KFC", "POPEYES", "CHIPOTLE", "TACO BELL", "WHITE SPOT", "EARLS",
  "CACTUS CLUB", "JOEY", "THE KEG", "DOMINOS", "PIZZA HUT", "FRESHII", "MUCHO BURRITO", "NANDOS", "OPA",
  "UBER EATS", "UBEREATS", "DOORDASH", "SKIP THE DISHES", "SKIPTHEDISHES", "FANTUAN",
];

const HOTEL_WORDS = [
  "HOTEL", "HOTELS", "MOTEL", "INN", "RESORT", "LODGE", "SUITES", "MARRIOTT", "HILTON", "HYATT", "FAIRMONT", "WESTIN", "SHERATON",
  "BEST WESTERN", "HOLIDAY INN", "DELTA HOTELS", "AIRBNB", "BOOKING COM", "HOTELS COM", "EXPEDIA", "VRBO",
];

const AIRLINE_WORDS = ["WESTJET", "FLAIR AIR", "FLAIRAIR", "PORTER AIR", "AIRLINES", "AIRLINE", "AIRWAYS", "AIR TRANSAT", "PACIFIC COASTAL", "HARBOUR AIR", "HELIJET", "ALASKA AIR", "UNITED AIR", "DELTA AIR"];

const OTHER_TRAVEL_WORDS = [
  "TRAVEL", "TOURS", "VIATOR", "CAR RENTAL", "ENTERPRISE RENT", "BUDGET RENT", "HERTZ", "AVIS", "NATIONAL CAR", "ALAMO", "EVO CAR", "MODO",
  "BC FERRIES", "BCFERRIES", "VIA RAIL", "AMTRAK", "FLIXBUS", "AIRPORT", "YVR", "DUTY FREE", "PARKING",
];

function containsAny(merchant: string, words: string[]) {
  const normalized = normalizeMerchant(merchant);
  return words.some((word) => normalized.includes(normalizeMerchant(word)));
}

export function isRestaurantLike(merchant: string) {
  return containsAny(merchant, RESTAURANT_WORDS);
}

/**
 * Classify one charge:
 * 1. Card payments are payments.
 * 2. Everything on Jade's card is shared 50/50.
 * 3. On JF's card (and anything else), explicit merchant rules win.
 * 4. Hotels and flights are shared. Restaurants over $50 are shared.
 * 5. Cafés, bakeries, fast food and restaurants at $50 or less go to review.
 * 6. Unfamiliar travel and new merchants go to review.
 */
export function classifyTransaction(transaction: ClassifyInput, rules: Rule[], isPayment = false): Classification {
  if (isPayment) return { category: "Payment", tag: "Other", classifiedBy: "payment", reviewReason: "Card payment" };
  const paymentRule = rules.find((item) => item.autoApply && item.category === "Payment" && ruleMatches(item, transaction.merchant));
  if (paymentRule) return { category: "Payment", tag: "Other", classifiedBy: "rule", reviewReason: `Card payment rule: ${firstPattern(paymentRule)}` };
  if (isJadeCard(transaction)) return { category: "Shared", tag: guessTag(transaction.merchant), classifiedBy: "jade-card", reviewReason: "Jade's card: always shared 50/50" };

  const rule = rules.find((item) => item.autoApply && ruleMatches(item, transaction.merchant));
  if (rule) {
    return {
      category: rule.category,
      tag: rule.tag,
      classifiedBy: "rule",
      reviewReason: rule.category === "Review" ? `Rule: always review ${firstPattern(rule)}` : `Rule: ${firstPattern(rule)}`,
    };
  }

  if (containsAny(transaction.merchant, HOTEL_WORDS)) return { category: "Shared", tag: "Travel", classifiedBy: "type-rule", reviewReason: "Hotel: shared" };
  if (containsAny(transaction.merchant, AIRLINE_WORDS)) return { category: "Shared", tag: "Travel", classifiedBy: "type-rule", reviewReason: "Flight: shared" };

  if (isRestaurantLike(transaction.merchant)) {
    const tag: Tag = containsAny(transaction.merchant, ["CAFE", "COFFEE", "ESPRESSO", "STARBUCKS", "TIM HORTONS", "BLENZ", "JJ BEAN", "WAVES COFFEE", "BREKA", "BAKERY", "DONUT", "BAGEL"])
      ? "Coffee"
      : "Restaurant";
    if (transaction.amount > 50) return { category: "Shared", tag, classifiedBy: "type-rule", reviewReason: "Restaurant over $50: shared" };
    return { category: "Review", tag, classifiedBy: "type-rule", reviewReason: transaction.amount === 50 ? "Café/restaurant at exactly $50" : "Café/restaurant $50 or less" };
  }

  if (containsAny(transaction.merchant, OTHER_TRAVEL_WORDS)) return { category: "Review", tag: "Travel", classifiedBy: "type-rule", reviewReason: "Unfamiliar travel charge" };

  return { category: "Review", tag: "Other", classifiedBy: "unmatched", reviewReason: "New merchant" };
}

function firstPattern(rule: Pick<Rule, "merchantPattern">) {
  return rule.merchantPattern.split("|")[0].trim();
}

function guessTag(merchant: string): Tag {
  if (containsAny(merchant, HOTEL_WORDS) || containsAny(merchant, AIRLINE_WORDS) || containsAny(merchant, OTHER_TRAVEL_WORDS)) return "Travel";
  if (isRestaurantLike(merchant)) return "Restaurant";
  return "Other";
}

/** Build a remembered merchant rule from a statement descriptor: first words, without store numbers. */
export function createRule(merchant: string, category: Category, tag: Tag): Rule {
  const words = normalizeMerchant(merchant)
    .trim()
    .split(" ")
    .filter((word) => word && !/\d/.test(word));
  const pattern = words.slice(0, 3).join(" ") || merchant.toUpperCase().trim();
  return {
    id: `rule-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    merchantPattern: pattern,
    category,
    tag,
    autoApply: true,
  };
}

/** Rules a person saved come before the built-in defaults, so they win. */
export function orderedRules(rules: Rule[]) {
  return [...rules.filter((rule) => !rule.id.startsWith("default-")), ...rules.filter((rule) => rule.id.startsWith("default-"))];
}
