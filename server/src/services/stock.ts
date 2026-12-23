import type { Tx } from "../db/connection.js";
import { InventoryTxn as TxnModel } from "../db/models.js";
import { insert } from "../db/repo.js";
import { layerKey, stockLayers, type Layer } from "../domain/inventory.js";
import type { Day, InventoryTxn, Location, TxnType, World } from "../domain/types.js";
import { conflict } from "../lib/errors.js";

export interface NewTxn {
  date: Day; type: TxnType; location: Location; quantity: number; variantId: string; purchaseLineId: string;
  dispatchLineId: string | null; refType: string; refId: string; refLabel: string; note?: string | null;
}

/** Adds one ledger row. Refuses to take a layer below zero unless explicitly allowed. */
export async function post(tx: Tx, w: World, t: NewTxn, allowNegative = false) {
  if (t.quantity === 0) return;
  if (t.quantity < 0 && !allowNegative) {
    const have = stockLayers(w.txns).find((l) => layerKey(l) === layerKey(t))?.quantity ?? 0;
    if (have + t.quantity < 0) {
      const sku = w.variants.find((v) => v.id === t.variantId)?.sku ?? "this product";
      throw conflict(
        `Not enough stock of ${sku} ${t.location === "OWN" ? "at your location" : "at Amazon"}: ${Math.max(0, have)} available, ${-t.quantity} needed.`,
        "INSUFFICIENT_STOCK",
      );
    }
  }
  w.txns.push(await insert<InventoryTxn>(TxnModel, { note: null, ...t }, tx));
}

/**
 * Brings the total posted for one reference and layer to `target` by adding the
 * difference. Editing a record therefore adds a correction row, never rewrites history.
 */
export async function postTo(tx: Tx, w: World, target: number, t: Omit<NewTxn, "quantity">) {
  const posted = w.txns
    .filter((x) => x.refType === t.refType && x.refId === t.refId && x.type === t.type && layerKey(x) === layerKey(t))
    .reduce((n, x) => n + x.quantity, 0);
  await post(tx, w, { ...t, quantity: target - posted, note: posted !== 0 ? "Correction after edit" : (t.note ?? null) });
}

/** Removes a deleted record's ledger rows. Callers must first check that nothing later depends on them. */
export async function erase(tx: Tx, w: World, refType: string, refId: string) {
  await TxnModel.deleteMany({ refType, refId }, { session: tx });
  w.txns = w.txns.filter((t) => !(t.refType === refType && t.refId === refId));
}

/** Layers of one variant at one place, oldest arrival first. */
export function layersInOrder(w: World, variantId: string, location: Location): Layer[] {
  const batchOrder = new Map(w.batches.flatMap((b) => b.lines.map((l) => [l.id, `${b.purchaseDate}|${b.createdAt}`] as const)));
  const dispatchOrder = new Map(w.dispatches.flatMap((d) => d.lines.map((l) => [l.id, `${d.dispatchDate}|${d.createdAt}`] as const)));
  const key = (l: Layer) => `${l.dispatchLineId ? dispatchOrder.get(l.dispatchLineId) : ""}#${batchOrder.get(l.purchaseLineId)}`;
  return stockLayers(w.txns)
    .filter((l) => l.variantId === variantId && l.location === location)
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
