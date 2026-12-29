import mongoose, { Schema, Model } from "mongoose";

export interface ICounter {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<ICounter>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { collection: "counters", versionKey: false }
);

export const Counter: Model<ICounter> =
  mongoose.models.Counter || mongoose.model<ICounter>("Counter", CounterSchema);

/**
 * Atomically reserves `count` sequential integer values for a named counter.
 * Returns the starting sequence number (inclusive) and ending sequence number (inclusive).
 */
export async function reserveSequenceRange(
  counterId: string,
  count: number
): Promise<{ start: number; end: number }> {
  const updated = await Counter.findOneAndUpdate(
    { _id: counterId },
    { $inc: { seq: count } },
    { new: true, upsert: true }
  ).lean();

  if (!updated) {
    throw new Error(`Failed to increment counter: ${counterId}`);
  }

  const end = updated.seq;
  const start = end - count + 1;
  return { start, end };
}
