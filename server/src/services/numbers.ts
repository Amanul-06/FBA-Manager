import type { Tx } from "../db/connection.js";
import { ProductNumber as NumberModel } from "../db/models.js";
import { insert, update } from "../db/repo.js";
import { planNumbers } from "../domain/numbering.js";
import { isPhysicallyBack } from "../domain/status.js";
import type { Order, ProductNumber, ProductNumberEvent, World } from "../domain/types.js";

/** How many permanent numbers a line should hold: units sold minus units physically back. */
export const wantedNumbers = (w: World, order: Order, itemId: string) => {
  if (order.status === "CANCELLED") return 0;
  const item = order.items.find((i) => i.id === itemId);
  if (!item) return 0;
  return item.quantity - w.returns.filter((r) => r.orderItemId === itemId && isPhysicallyBack(r)).reduce((n, r) => n + r.quantity, 0);
};

/** Gives out or releases numbers for one order line and records why, inside the caller's transaction. */
export async function syncNumbers(tx: Tx, w: World, order: Order, itemId: string, wanted: number, reason: string) {
  const variantId = order.items.find((i) => i.id === itemId)?.variantId;
  const sku = w.variants.find((v) => v.id === variantId)?.sku ?? "?";
  const plan = planNumbers(w.numbers, itemId, wanted, w.settings.reuseReturnedNumbers);
  const event = (type: string): ProductNumberEvent => ({ type, amazonOrderId: order.amazonOrderId, sku, reason, at: new Date().toISOString() });

  for (const number of plan.release) {
    const row = w.numbers.find((n) => n.id === number)!;
    Object.assign(row, await update<ProductNumber>(NumberModel, number, { status: "RELEASED", orderId: null, orderItemId: null, events: [...row.events, event("RELEASED")] }, tx));
  }
  for (const { number, reused } of plan.assign) {
    const owner = { status: "ACTIVE", orderId: order.id, orderItemId: itemId };
    if (reused) {
      const row = w.numbers.find((n) => n.id === number)!;
      Object.assign(row, await update<ProductNumber>(NumberModel, number, { ...owner, events: [...row.events, event("REASSIGNED")] }, tx));
    } else w.numbers.push(await insert<ProductNumber>(NumberModel, { _id: number, ...owner, events: [event("ASSIGNED")] }, tx));
  }
}

/** Notes in the history that a refunded unit never came back, so its number stays used. */
export async function noteKeptNumbers(tx: Tx, w: World, order: Order, itemId: string, quantity: number, reference: string) {
  const sku = w.variants.find((v) => v.id === order.items.find((i) => i.id === itemId)?.variantId)?.sku ?? "?";
  const mine = w.numbers.filter((n) => n.orderItemId === itemId && n.status === "ACTIVE" && !n.events.some((e) => e.type === "KEPT_NOT_RETURNED" && e.amazonOrderId === order.amazonOrderId))
    .sort((a, b) => b.id - a.id).slice(0, quantity);
  for (const n of mine)
    Object.assign(n, await update<ProductNumber>(NumberModel, n.id, {
      events: [...n.events, { type: "KEPT_NOT_RETURNED", amazonOrderId: order.amazonOrderId, sku, reason: `${reference}: refunded, product not returned`, at: new Date().toISOString() }],
    }, tx));
}
