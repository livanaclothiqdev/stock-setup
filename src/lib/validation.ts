import { z } from "zod";
import { EXPENSE_PAYERS, PAYMENT_MODES } from "@/lib/constants";

export const loginSchema = z.object({
  pin: z
    .string()
    .trim()
    .min(1, "Please enter the store PIN.")
    .max(32, "PIN is too long."),
});

export const createStockSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter an item name.")
    .max(120, "Item name is too long."),
  category: z
    .string()
    .trim()
    .min(1, "Please select a dress type.")
    .max(60, "Dress type name is too long."),
  color: z
    .string()
    .trim()
    .min(1, "Please choose or type a color.")
    .max(60, "Color name is too long."),
  size: z
    .string()
    .trim()
    .min(1, "Please select a size.")
    .max(40, "Size label is too long."),
  purchasePrice: z.coerce
    .number()
    .finite("Enter a valid cost price.")
    .min(0, "Cost price cannot be negative.")
    .max(1000000, "Cost price is too large."),
  markedPrice: z.coerce
    .number()
    .finite("Enter a valid MRP.")
    .min(1, "MRP must be at least ₹1.")
    .max(1000000, "MRP is too large."),
  purchaseDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: "Please select a valid purchase date.",
    }),
  supplierLocation: z
    .string()
    .trim()
    .max(100, "Supplier location is too long.")
    .optional(),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(100, "Maximum 100 pieces at a time."),
});

export const billItemInputSchema = z.object({
  itemId: z
    .string()
    .trim()
    .min(2, "Invalid item code.")
    .max(40, "Invalid item code."),
  discount: z.coerce
    .number()
    .finite("Discount must be a valid number.")
    .min(0, "Discount cannot be negative.")
    .max(1000000)
    .optional(),
  finalSoldPrice: z.coerce
    .number()
    .finite("Final price must be a valid number.")
    .min(0, "Final price cannot be negative.")
    .max(1000000)
    .optional(),
});

const paymentModeIds = PAYMENT_MODES.map((m) => m.id) as [
  "UPI",
  "CASH",
  "CARD",
];

export const createBillSchema = z.object({
  items: z
    .array(billItemInputSchema)
    .min(1, "Add at least one item to submit the bill.")
    .max(100, "Too many items in one bill."),
  paymentMode: z.enum(paymentModeIds).default("UPI"),
  customerName: z
    .string()
    .trim()
    .max(100, "Customer name is too long.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  customerMobile: z
    .string()
    .trim()
    .max(20, "Mobile number is too long.")
    .refine(
      (v) => v === "" || /^[0-9+\-\s]{7,20}$/.test(v),
      "Enter a valid mobile number or leave it blank."
    )
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
});

export const updateSettingsSchema = z.object({
  field: z.enum(["categories", "sizes", "supplierLocations"]),
  values: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Option cannot be empty.")
        .max(60, "Option name is too long (max 60 characters).")
    )
    .max(60, "Too many options (max 60)."),
});

export const createExpenseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Please enter what you spent on.")
    .max(120, "Name is too long."),
  date: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: "Please select a valid date.",
    }),
  amount: z.coerce
    .number()
    .finite("Enter a valid amount.")
    .gt(0, "Amount must be greater than ₹0.")
    .max(10000000, "Amount is too large."),
  shop: z
    .string()
    .trim()
    .max(120, "Shop name is too long.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  place: z
    .string()
    .trim()
    .max(120, "Place name is too long.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  paidBy: z.enum(EXPENSE_PAYERS, {
    message: "Please choose who paid.",
  }),
});
