import { createHash } from "node:crypto";
import mongoose, { type ClientSession } from "mongoose";
import { ALL_MODELS, Lock } from "./models.js";

export type Tx = ClientSession;

/** Changes whenever a collection or index changes, so they are set up once and not on every start. */
const SCHEMA = createHash("sha256").update(JSON.stringify(ALL_MODELS.map((m) => [m.collection.name, m.schema.indexes()]))).digest("hex").slice(0, 16);

export async function connect(uri = process.env.MONGODB_URI, dbName = process.env.MONGODB_DB || "fba_manager") {
  if (!uri) throw new Error("MONGODB_URI is not set. On your computer, copy server/.env.example to server/.env and paste your MongoDB connection string. On Vercel, add it under Settings, Environment Variables.");
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000, autoIndex: false });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw new Error(
      "This MongoDB server does not support transactions, which the app needs to keep stock and money consistent. " +
      "Use MongoDB Atlas (the free tier works) or start your local server as a replica set. See the README.",
    );
  if (((await Lock.findById("ledger").lean()) as any)?.schema === SCHEMA) return;
  // Collections and unique indexes must exist before the first transaction.
  for (const m of ALL_MODELS) {
    await m.createCollection();
    await m.createIndexes();
  }
  await Lock.updateOne({ _id: "ledger" }, { $setOnInsert: { n: 0 }, $set: { schema: SCHEMA } }, { upsert: true });
}

export const disconnect = () => mongoose.disconnect();

/**
 * Runs `fn` as one all-or-nothing transaction. Touching the lock first makes
 * competing writers retry, so two sales can never take the same stock or number.
 */
export async function transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(async () => {
      await Lock.updateOne({ _id: "ledger" }, { $inc: { n: 1 } }, { session });
      return fn(session);
    });
  } finally {
    await session.endSession();
  }
}
