import mongoose, { Schema, Model } from "mongoose";
import { CATEGORIES, SIZES, SUPPLIER_LOCATIONS } from "@/lib/constants";

export type OptionListKey = "categories" | "sizes" | "supplierLocations";

export interface IStoreSettings {
  _id: string;
  categories: string[];
  sizes: string[];
  supplierLocations: string[];
  updatedAt?: Date;
}

export const STORE_SETTINGS_ID = "store_options";

export const DEFAULT_STORE_OPTIONS: {
  categories: string[];
  sizes: string[];
  supplierLocations: string[];
} = {
  categories: [...CATEGORIES],
  sizes: [...SIZES],
  supplierLocations: [...SUPPLIER_LOCATIONS],
};

const StoreSettingsSchema = new Schema<IStoreSettings>(
  {
    _id: { type: String, required: true, default: STORE_SETTINGS_ID },
    categories: {
      type: [String],
      required: true,
      default: () => [...CATEGORIES],
    },
    sizes: {
      type: [String],
      required: true,
      default: () => [...SIZES],
    },
    supplierLocations: {
      type: [String],
      required: true,
      default: () => [...SUPPLIER_LOCATIONS],
    },
  },
  {
    collection: "settings",
    timestamps: true,
    versionKey: false,
  }
);

export const StoreSettings: Model<IStoreSettings> =
  mongoose.models.StoreSettings ||
  mongoose.model<IStoreSettings>("StoreSettings", StoreSettingsSchema);

/**
 * Fetches store dropdown/chip options from MongoDB, creating the document with
 * default options on first run.
 */
export async function getOrCreateStoreSettings(): Promise<{
  categories: string[];
  sizes: string[];
  supplierLocations: string[];
}> {
  const doc = await StoreSettings.findOneAndUpdate(
    { _id: STORE_SETTINGS_ID },
    {
      $setOnInsert: {
        _id: STORE_SETTINGS_ID,
        categories: DEFAULT_STORE_OPTIONS.categories,
        sizes: DEFAULT_STORE_OPTIONS.sizes,
        supplierLocations: DEFAULT_STORE_OPTIONS.supplierLocations,
      },
    },
    { new: true, upsert: true }
  ).lean();

  return {
    categories:
      doc?.categories && doc.categories.length > 0
        ? doc.categories
        : DEFAULT_STORE_OPTIONS.categories,
    sizes:
      doc?.sizes && doc.sizes.length > 0
        ? doc.sizes
        : DEFAULT_STORE_OPTIONS.sizes,
    supplierLocations: doc?.supplierLocations ?? DEFAULT_STORE_OPTIONS.supplierLocations,
  };
}
