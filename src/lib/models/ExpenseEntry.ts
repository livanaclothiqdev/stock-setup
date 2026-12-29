import mongoose, { Schema, Model } from "mongoose";

export interface IExpenseEntry {
  _id?: mongoose.Types.ObjectId | string;
  name: string;
  date: Date;
  amount: number;
  shop?: string;
  place?: string;
  paidBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const ExpenseEntrySchema = new Schema<IExpenseEntry>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    date: {
      type: Date,
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    shop: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    place: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    paidBy: {
      type: String,
      trim: true,
      maxlength: 60,
      index: true,
    },
  },
  {
    collection: "expenses",
    timestamps: true,
    versionKey: false,
  }
);

ExpenseEntrySchema.index({ date: -1, createdAt: -1 });

export const ExpenseEntry: Model<IExpenseEntry> =
  mongoose.models.ExpenseEntry ||
  mongoose.model<IExpenseEntry>("ExpenseEntry", ExpenseEntrySchema);
