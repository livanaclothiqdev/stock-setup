import mongoose from "mongoose";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  // eslint-disable-next-line no-var
  var mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = global.mongooseCache ?? {
  conn: null,
  promise: null,
};

global.mongooseCache = cached;

/**
 * Global cached Mongoose connection helper to prevent connection exhaustion
 * across Vercel serverless function invocations and Next.js hot reloads.
 */
export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not defined. Please add it to your environment variables."
    );
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 5,
        minPoolSize: 0,
        maxIdleTimeMS: 60000,
        connectTimeoutMS: 10000,
        serverSelectionTimeoutMS: 10000,
      })
      .catch((err) => {
        cached.promise = null;
        throw err;
      });
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}

/**
 * Lightweight MongoDB ping reusing the cached serverless connection.
 * Used by /api/health to keep Atlas M0 active and pre-warm cold connections
 * without scanning any collections.
 */
export async function pingDatabase(): Promise<number> {
  const start = Date.now();
  const conn = await connectToDatabase();
  const db = conn.connection.db;
  if (!db) {
    throw new Error("Database handle unavailable.");
  }
  await db.admin().command({ ping: 1 });
  return Date.now() - start;
}
