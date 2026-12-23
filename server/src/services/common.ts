import type { Model } from "mongoose";
import type { Tx } from "../db/connection.js";
import { Activity } from "../db/models.js";
import { insert, list } from "../db/repo.js";
import { conflict } from "../lib/errors.js";

export interface Actor { id: string; name: string; role: "OWNER" | "MANAGER" | "VIEWER" }

export async function log(tx: Tx, actor: Actor, action: string, entityType: string, entityId: string | null, summary: string, before: unknown = null, after: unknown = null) {
  await insert(Activity, { userName: actor.name, action, entityType, entityId, summary, before, after }, tx);
}

export const nextInSeries = (prefix: string, used: string[]) => {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  const max = used.reduce((m, r) => Math.max(m, Number(re.exec(r)?.[1] ?? 0)), 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
};

/** Uses the typed reference if it is free, or picks the next in the series. */
export async function claimReference(tx: Tx, m: Model<any>, prefix: string, typed: string | null, selfId?: string): Promise<string> {
  const rows = await list<{ id: string; reference: string }>(m, tx);
  const others = rows.filter((r) => r.id !== selfId);
  if (!typed) return rows.find((r) => r.id === selfId)?.reference ?? nextInSeries(prefix, others.map((r) => r.reference));
  if (others.some((r) => r.reference === typed)) throw conflict(`${typed} is already used. Choose another reference.`, "DUPLICATE_REFERENCE");
  return typed;
}
