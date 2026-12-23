import { gunzipSync, gzipSync } from "node:zlib";
import mongoose from "mongoose";
import { transaction, type Tx } from "../db/connection.js";
import { BUSINESS_MODELS, Snapshot } from "../db/models.js";
import { plain } from "../db/repo.js";
import { badRequest, notFound } from "../lib/errors.js";
import { log, type Actor } from "./common.js";

const FORMAT = "fba-manager-backup";
const KEEP = 30;
export interface Backup { format: string; version: number; createdAt: string; data: Record<string, any[]> }

/** Every business record. Logins and passwords are never included. */
export async function buildBackup(tx?: Tx): Promise<Backup> {
  const data: Record<string, any[]> = {};
  for (const [name, m] of Object.entries(BUSINESS_MODELS)) data[name] = plain(await m.find({}, null, { session: tx ?? null }).lean());
  return { format: FORMAT, version: 1, createdAt: new Date().toISOString(), data };
}
const countRows = (b: Backup) => Object.entries(b.data).filter(([k]) => k !== "activityLogs").reduce((n, [, r]) => n + r.length, 0);

export async function takeSnapshot(reason: string) {
  const b = await buildBackup();
  const row = await Snapshot.create({ reason, records: countRows(b), data: gzipSync(JSON.stringify(b)) });
  const old = await Snapshot.find({}, { _id: 1 }).sort({ createdAt: -1 }).skip(KEEP).lean();
  await Snapshot.deleteMany({ _id: { $in: old.map((x: any) => x._id) } });
  return { id: row._id as string };
}
/** One automatic snapshot a day, taken on the first change of the day. */
export async function dailySnapshot() {
  const last = await Snapshot.findOne({}, { createdAt: 1 }).sort({ createdAt: -1 }).lean<{ createdAt: Date }>();
  if (!last || Date.now() - last.createdAt.getTime() > 864e5) await takeSnapshot("Automatic daily snapshot");
}
export const listSnapshots = async () => plain(await Snapshot.find({}, { data: 0 }).sort({ createdAt: -1 }).lean());
export async function readSnapshot(id: string): Promise<Backup> {
  const s = await Snapshot.findById(id);
  if (!s) throw notFound("Snapshot");
  return JSON.parse(gunzipSync(s.data).toString("utf8"));
}

/** Accepts the downloaded file as it is, or compressed by the browser to fit upload limits. */
export function parseBackup(file: Buffer): Backup {
  let b: any;
  try { b = JSON.parse((file[0] === 0x1f && file[1] === 0x8b ? gunzipSync(file, { maxOutputLength: 300 * 1024 * 1024 }) : file).toString("utf8")); } catch { throw badRequest("This file is not a backup from this app."); }
  if (b?.format !== FORMAT || typeof b.data !== "object" || b.data === null) throw badRequest("This file is not a backup from this app.");
  if (b.version !== 1) throw badRequest("This backup was made by a newer version of the app.");
  for (const name of Object.keys(BUSINESS_MODELS)) if (!Array.isArray(b.data[name])) throw badRequest(`The backup is incomplete: "${name}" is missing.`);
  return b;
}

async function wipe(tx: Tx, keepSettings: boolean) {
  for (const [name, m] of Object.entries(BUSINESS_MODELS)) if (!(keepSettings && name === "settings")) await m.deleteMany({}, { session: tx });
}

/** Replaces all business data in one transaction, after saving the current state. */
export async function restore(actor: Actor, b: Backup, source: string) {
  await takeSnapshot("Before restoring a backup");
  await transaction(async (tx) => {
    await wipe(tx, false);
    for (const [name, m] of Object.entries(BUSINESS_MODELS)) {
      const docs = b.data[name]!.map(({ id, ...rest }: any) => ({ _id: id, ...rest }));
      for (let i = 0; i < docs.length; i += 500) await m.insertMany(docs.slice(i, i + 500), { session: tx, timestamps: false });
    }
    await log(tx, actor, "RESTORED", "Backup", null, `Restored all data from ${source}`);
  });
}

export async function clearAll(actor: Actor) {
  await takeSnapshot("Before clearing all data");
  await transaction(async (tx) => {
    await wipe(tx, true);
    await log(tx, actor, "DELETED", "Backup", null, "Cleared all business data");
  });
}

export const isEmpty = async () => (await mongoose.connection.db!.collection("products").countDocuments({}, { limit: 1 })) === 0;
