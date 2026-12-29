import mongoose, { Schema, Model } from "mongoose";
import { ITEM_STATUSES, type ItemStatus } from "@/lib/constants";

export interface IStockItem {
  itemId: string;
  barcodeValue: string;
  name: string;
  category: string;
  color: string;
  size: string;
  purchasePrice: number;
  markedPrice: number;
  purchaseDate: Date;
  supplierLocation?: string;
  status: ItemStatus;
  soldDate?: Date;
  billId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const StockItemSchema = new Schema<IStockItem>(
  {
    itemId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      uppercase: true,
      trim: true,
    },
    barcodeValue: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    color: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    size: {
      type: String,
      required: true,
      trim: true,
    },
    purchasePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    markedPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    purchaseDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    supplierLocation: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    status: {
      type: String,
      enum: ITEM_STATUSES,
      required: true,
      default: "IN_STOCK",
      index: true,
    },
    soldDate: {
      type: Date,
    },
    billId: {
      type: String,
      index: true,
    },
  },
  {
    collection: "items",
    timestamps: true,
  }
);

StockItemSchema.index({ status: 1, category: 1 });
StockItemSchema.index({ createdAt: -1 });

export const StockItem: Model<IStockItem> =
  mongoose.models.StockItem ||
  mongoose.model<IStockItem>("StockItem", StockItemSchema);
