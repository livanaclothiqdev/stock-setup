import mongoose, { Schema, Model } from "mongoose";
import type { PaymentMode } from "@/lib/constants";

export interface IBillItem {
  itemId: string;
  name: string;
  category: string;
  color: string;
  size: string;
  purchasePrice: number;
  markedPrice: number;
  discount: number;
  finalSoldPrice: number;
  netProfit: number;
}

export interface IBill {
  billId: string;
  timestamp: Date;
  items: IBillItem[];
  subtotal: number;
  totalDiscount: number;
  grandTotal: number;
  totalProfit: number;
  paymentMode: PaymentMode;
  customerName?: string;
  customerMobile?: string;
}

const BillItemSchema = new Schema<IBillItem>(
  {
    itemId: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    size: { type: String, required: true, trim: true },
    purchasePrice: { type: Number, required: true, min: 0 },
    markedPrice: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0 },
    finalSoldPrice: { type: Number, required: true, min: 0 },
    netProfit: { type: Number, required: true },
  },
  { _id: false }
);

const BillSchema = new Schema<IBill>(
  {
    billId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    items: {
      type: [BillItemSchema],
      required: true,
      validate: {
        validator: (v: IBillItem[]) => Array.isArray(v) && v.length > 0,
        message: "A bill must contain at least one item.",
      },
    },
    subtotal: { type: Number, required: true, min: 0 },
    totalDiscount: { type: Number, required: true, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    totalProfit: { type: Number, required: true },
    paymentMode: {
      type: String,
      enum: ["UPI", "CASH", "CARD"],
      required: true,
      default: "UPI",
    },
    customerName: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    customerMobile: {
      type: String,
      trim: true,
      maxlength: 20,
      index: true,
    },
  },
  {
    collection: "bills",
    versionKey: false,
  }
);

BillSchema.index({ timestamp: -1 });

export const Bill: Model<IBill> =
  mongoose.models.Bill || mongoose.model<IBill>("Bill", BillSchema);
