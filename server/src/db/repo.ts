import type { Model } from "mongoose";
import mongoose from "mongoose";
import { DEFAULT_SETTINGS, type AppSettings, type World } from "../domain/types.js";
import * as M from "./models.js";
import type { Tx } from "./connection.js";

/** Mongo document to plain record: exact decimals become strings, `_id` becomes `id`. */
export function plain(v: any): any {
  if (v === null || v === undefined) return v ?? null;
  if (v instanceof mongoose.Types.Decimal128) return v.toString();
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "object" && !Buffer.isBuffer(v) && v._bsontype === undefined) {
    const out: any = {};
    for (const [k, x] of Object.entries(v)) out[k === "_id" ? "id" : k] = plain(x);
    return out;
  }
  return v;
}

export const list = async <T>(m: Model<any>, tx?: Tx, filter: object = {}, sort: Record<string, 1 | -1> = {}): Promise<T[]> =>
  plain(await m.find(filter, null, { session: tx ?? null }).sort(sort).lean());
export const get = async <T>(m: Model<any>, id: string, tx?: Tx): Promise<T | null> =>
  plain(await m.findById(id, null, { session: tx ?? null }).lean());
export const insert = async <T>(m: Model<any>, data: object, tx: Tx): Promise<T> => {
  const [doc] = await m.create([data], { session: tx });
  return plain(doc.toObject());
};
export const update = async <T>(m: Model<any>, id: string | number, data: object, tx: Tx): Promise<T> =>
  plain(await m.findByIdAndUpdate(id, { $set: data }, { session: tx, returnDocument: "after", runValidators: true }).lean());
export const remove = (m: Model<any>, id: string, tx: Tx) => m.deleteOne({ _id: id }, { session: tx });

export async function getSettings(tx?: Tx): Promise<AppSettings> {
  const row = await get<{ value: Partial<AppSettings> }>(M.Setting, "app", tx);
  return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) };
}

export async function loadWorld(tx?: Tx): Promise<World> {
  const jobs = {
    settings: () => getSettings(tx),
    products: () => list(M.Product, tx, {}, { name: 1 }),
    variants: () => list(M.Variant, tx, {}, { createdAt: 1 }),
    batches: () => list(M.PurchaseBatch, tx, {}, { purchaseDate: 1, createdAt: 1 }),
    dispatches: () => list(M.Dispatch, tx, {}, { dispatchDate: 1, createdAt: 1 }),
    txns: () => list(M.InventoryTxn, tx, {}, { createdAt: 1 }),
    adjustments: () => list(M.Adjustment, tx, {}, { date: 1 }),
    orders: () => list(M.Order, tx, {}, { orderDate: 1, serial: 1 }),
    numbers: () => list(M.ProductNumber, tx, {}, { _id: 1 }),
    returns: () => list(M.Return, tx, {}, { returnDate: 1, createdAt: 1 }),
    reimbursements: () => list(M.Reimbursement, tx, {}, { claimDate: 1 }),
    settlements: () => list(M.Settlement, tx, {}, { date: 1, createdAt: 1 }),
    payments: () => list(M.UnclePayment, tx, {}, { date: 1 }),
    expenses: () => list(M.Expense, tx, {}, { date: 1 }),
    taxRecords: () => list(M.TaxRecord, tx, {}, { date: 1 }),
  };
  const out: any = {};
  // A Mongo transaction allows one operation at a time; plain reads can run together.
  if (tx) for (const [k, f] of Object.entries(jobs)) out[k] = await f();
  else await Promise.all(Object.entries(jobs).map(async ([k, f]) => (out[k] = await f())));
  return out as World;
}
