export const STORE_NAME = process.env.NEXT_PUBLIC_STORE_NAME || "Livana Clothiq";
export const STORE_LOCATION = process.env.NEXT_PUBLIC_STORE_LOCATION || "Alur, Kodakara";
export const LABEL_BRAND_LINE = "LIVANA CLOTHIQ";

export const CATEGORIES = [
  "Kurti",
  "Saree",
  "Top",
  "Bottom",
  "Set",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const SIZES = [
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "Free Size",
] as const;

export type Size = (typeof SIZES)[number];

export const QUICK_COLORS = [
  { name: "Black", hex: "#111827" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Maroon", hex: "#7F1D1D" },
  { name: "Red", hex: "#DC2626" },
  { name: "Pink", hex: "#EC4899" },
  { name: "Blue", hex: "#2563EB" },
  { name: "Navy", hex: "#1E3A8A" },
  { name: "Green", hex: "#15803D" },
  { name: "Yellow", hex: "#EAB308" },
  { name: "Purple", hex: "#7E22CE" },
  { name: "Beige", hex: "#D6C5B3" },
  { name: "Brown", hex: "#78350F" },
  { name: "Teal", hex: "#0F766E" },
  { name: "Orange", hex: "#EA580C" },
  { name: "Grey", hex: "#6B7280" },
  { name: "Gold", hex: "#CA8A04" },
] as const;

export const SUPPLIER_LOCATIONS = [
  "Kochi Broadway",
  "Bengaluru Chikpet",
  "Other",
] as const;

export const EXPENSE_PAYERS = [
  "Babu",
  "Aleena",
  "Jolly",
  "Amal",
  "Livana Account",
] as const;

export type ExpensePayer = (typeof EXPENSE_PAYERS)[number];

export const PAYMENT_MODES = [
  { id: "UPI", label: "PayApp / UPI" },
  { id: "CASH", label: "Cash" },
  { id: "CARD", label: "Card" },
] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number]["id"];

export const ITEM_STATUSES = ["IN_STOCK", "SOLD", "RETURNED"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const ITEM_ID_PREFIX = "LC";
export const ITEM_ID_OFFSET = 1000; // First item is LC1001
export const SESSION_COOKIE_NAME = "lc_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
