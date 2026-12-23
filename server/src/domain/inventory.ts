import type { Allocation, InventoryTxn, Location } from "./types.js";

export interface Layer { location: Location; variantId: string; purchaseLineId: string; dispatchLineId: string | null; quantity: number }

export const layerKey = (l: { location: Location; purchaseLineId: string; dispatchLineId: string | null }) =>
  `${l.location}|${l.purchaseLineId}|${l.dispatchLineId ?? ""}`;

/** Current stock per layer = the sum of its ledger entries. */
export function stockLayers(txns: Pick<InventoryTxn, "location" | "variantId" | "purchaseLineId" | "dispatchLineId" | "quantity">[]): Layer[] {
  const map = new Map<string, Layer>();
  for (const t of txns) {
    const k = layerKey(t);
    const cur = map.get(k);
    if (cur) cur.quantity += t.quantity;
    else map.set(k, { location: t.location, variantId: t.variantId, purchaseLineId: t.purchaseLineId, dispatchLineId: t.dispatchLineId, quantity: t.quantity });
  }
  return [...map.values()];
}

/** First in, first out. `layers` must already be in the order they arrived. Returns null when stock is short. */
export function takeFifo(layers: Layer[], quantity: number): Allocation[] | null {
  const out: Allocation[] = [];
  let need = quantity;
  for (const l of layers) {
    if (need === 0) break;
    if (l.quantity <= 0) continue;
    const q = Math.min(need, l.quantity);
    out.push({ purchaseLineId: l.purchaseLineId, dispatchLineId: l.dispatchLineId, quantity: q });
    need -= q;
  }
  return need === 0 ? out : null;
}

/** Picks which sold layers a returned unit goes back to: last sold first, skipping units already put back. */
export function restockLayers(allocations: Allocation[], alreadyRestocked: Allocation[], quantity: number): Allocation[] {
  const used = new Map<string, number>();
  const key = (a: Allocation) => `${a.purchaseLineId}|${a.dispatchLineId ?? ""}`;
  for (const a of alreadyRestocked) used.set(key(a), (used.get(key(a)) ?? 0) + a.quantity);
  const out: Allocation[] = [];
  let need = quantity;
  for (const a of [...allocations].reverse()) {
    const free = a.quantity - (used.get(key(a)) ?? 0);
    const q = Math.min(need, Math.max(0, free));
    if (q > 0) out.push({ ...a, quantity: q });
    need -= q;
  }
  return out;
}
