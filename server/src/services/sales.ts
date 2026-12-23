import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, type Tx } from "../db/connection.js";
import { Order as OrderModel, Return as ReturnModel } from "../db/models.js";
import { insert, loadWorld, remove, update } from "../db/repo.js";
import { restockLayers, takeFifo } from "../domain/inventory.js";
import { D } from "../domain/money.js";
import { isPhysicallyBack } from "../domain/status.js";
import type { Allocation, Day, Order, OrderItem, Return, World } from "../domain/types.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { day, dayOrNull, idOrNull, location, money, moneyOrNull, percent, qty, qty0, reference, signedMoneyOrNull, text, textOrNull } from "../lib/validation.js";
import { claimReference, log, type Actor } from "./common.js";
import { noteKeptNumbers, syncNumbers, wantedNumbers } from "./numbers.js";
import { layersInOrder, post } from "./stock.js";

export const orderInput = z.object({
  amazonOrderId: text("Amazon Order ID", 60), orderDate: day, customerName: textOrNull, paymentMode: textOrNull, address: textOrNull,
  pincode: textOrNull.refine((v) => v === null || /^\d{6}$/.test(v), "Pincode must be 6 digits"), state: textOrNull,
  status: z.enum(["ORDERED", "IN_TRANSIT", "DELIVERED", "CANCELLED"]).default("ORDERED"), shipFrom: location.default("AMAZON"),
  deliveryDate: dayOrNull, returnWindowEndOverride: dayOrNull, notes: textOrNull,
  amazonAmountReceived: signedMoneyOrNull, amazonShippingCost: money, shippingAlreadyDeducted: z.boolean().default(false), taxPaidOverride: moneyOrNull,
  items: z.array(z.object({
    id: idOrNull, variantId: text("Product"), quantity: qty, unitPrice: money,
    gstRate: z.preprocess((v) => (v === "" || v === undefined ? null : v), percent.nullable()),
    actualFee: moneyOrNull, packagingCost: moneyOrNull, miscCost: money,
  })).min(1, "Add at least one product"),
}).refine((o) => o.status !== "DELIVERED" || o.deliveryDate !== null, { path: ["deliveryDate"], error: "Enter the delivery date" })
  .refine((o) => !o.deliveryDate || o.deliveryDate >= o.orderDate, { path: ["deliveryDate"], error: "Delivery can't be before the order date" });
export type OrderInput = z.infer<typeof orderInput>;

const layerId = (a: Allocation) => `${a.purchaseLineId}|${a.dispatchLineId ?? ""}`;

async function takeStock(tx: Tx, w: World, o: { id: string; amazonOrderId: string; orderDate: Day; shipFrom: "OWN" | "AMAZON" }, item: OrderItem): Promise<Allocation[]> {
  const layers = layersInOrder(w, item.variantId, o.shipFrom);
  const taken = takeFifo(layers, item.quantity);
  if (!taken) {
    const have = layers.reduce((n, l) => n + Math.max(0, l.quantity), 0);
    const sku = w.variants.find((v) => v.id === item.variantId)?.sku;
    throw conflict(`Not enough ${sku} ${o.shipFrom === "AMAZON" ? "at Amazon" : "at your location"}: ${have} available, ${item.quantity} needed. Record the purchase or dispatch first.`, "INSUFFICIENT_STOCK");
  }
  for (const a of taken)
    await post(tx, w, { date: o.orderDate, type: "SALE", location: o.shipFrom, quantity: -a.quantity, variantId: item.variantId, ...{ purchaseLineId: a.purchaseLineId, dispatchLineId: a.dispatchLineId }, refType: "ORDER", refId: o.id, refLabel: o.amazonOrderId });
  return taken;
}

async function giveBack(tx: Tx, w: World, o: Order, item: OrderItem, note: string) {
  for (const a of item.allocations)
    await post(tx, w, { date: o.orderDate, type: "SALE_REVERSAL", location: o.shipFrom, quantity: a.quantity, variantId: item.variantId, purchaseLineId: a.purchaseLineId, dispatchLineId: a.dispatchLineId, refType: "ORDER", refId: o.id, refLabel: o.amazonOrderId, note });
}

export async function saveOrderTx(tx: Tx, actor: Actor, id: string | null, input: OrderInput): Promise<Order> {
  const w = await loadWorld(tx);
  const before = id ? w.orders.find((o) => o.id === id) : undefined;
  if (id && !before) throw notFound("Order");
  if (w.orders.some((o) => o.id !== id && o.amazonOrderId === input.amazonOrderId))
    throw conflict(`Order ${input.amazonOrderId} already exists.`, "DUPLICATE_ORDER");

  const orderId = id ?? randomUUID();
  const { items: itemInputs, ...header } = input;
  const head = { ...header, id: orderId };
  const returned = (itemId: string) => w.returns.some((r) => r.orderItemId === itemId);

  const items = itemInputs.map((i): OrderItem => {
    const v = w.variants.find((x) => x.id === i.variantId);
    if (!v) throw badRequest("One of the products no longer exists.");
    const old = before?.items.find((x) => x.id === i.id);
    const sameProduct = old?.variantId === i.variantId;
    return {
      id: old?.id ?? randomUUID(), variantId: i.variantId, quantity: i.quantity, unitPrice: i.unitPrice,
      // Rates are copied once, when the line is first sold.
      gstRate: i.gstRate ?? (sameProduct ? old!.gstRate : v.gstRate),
      feePercent: sameProduct ? old!.feePercent : v.feePercent, feeFixed: sameProduct ? old!.feeFixed : v.feeFixed,
      actualFee: i.actualFee, packagingCost: i.packagingCost ?? D(v.packagingCost).times(i.quantity).toFixed(2), miscCost: i.miscCost,
      allocations: old?.allocations ?? [],
    };
  });

  const wasLive = before !== undefined && before.status !== "CANCELLED";
  const isLive = input.status !== "CANCELLED";
  if (wasLive && !isLive && w.returns.some((r) => r.orderId === id)) throw conflict("This order has returns, so it can't be cancelled. Delete the returns first.");
  const movesStock = (old: OrderItem, next?: OrderItem) =>
    !next || old.variantId !== next.variantId || old.quantity !== next.quantity || !isLive || before!.shipFrom !== input.shipFrom;

  // 1. Put back stock for lines that were removed, changed or cancelled.
  for (const old of before?.items ?? []) {
    const next = items.find((x) => x.id === old.id);
    if (!movesStock(old, next)) continue;
    if (returned(old.id)) throw conflict("A product on this order has a return, so its product, quantity and source can't change. Edit or delete the return first.");
    if (wasLive) await giveBack(tx, w, before!, old, isLive ? "Order edited" : "Order cancelled");
    if (next) next.allocations = [];
    if (!next) await syncNumbers(tx, w, before!, old.id, 0, "Removed from order");
  }
  // 2. Take stock for lines that need it.
  if (isLive) for (const it of items) if (it.allocations.length === 0) it.allocations = await takeStock(tx, w, head, it);

  const serial = before?.serial ?? w.orders.reduce((m, o) => Math.max(m, o.serial), 0) + 1;
  const data = { ...header, serial, items };
  const saved = id ? await update<Order>(OrderModel, id, data, tx) : await insert<Order>(OrderModel, { _id: orderId, settlementId: null, ...data }, tx);
  // 3. Product numbers follow the units.
  for (const it of saved.items) await syncNumbers(tx, w, saved, it.id, wantedNumbers(w, saved, it.id), !isLive ? "Order cancelled" : id ? "Order edited" : "Sold");

  await log(tx, actor, id ? (wasLive && !isLive ? "CANCELLED" : "UPDATED") : "CREATED", "Order", saved.id,
    `${id ? (wasLive && !isLive ? "Cancelled" : "Edited") : "Added"} order ${saved.amazonOrderId}`, before ?? null, saved);
  return saved;
}
export const saveOrder = (actor: Actor, id: string | null, input: OrderInput) => transaction((tx) => saveOrderTx(tx, actor, id, input));

export async function deleteOrder(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const o = w.orders.find((x) => x.id === id);
    if (!o) throw notFound("Order");
    if (w.returns.some((r) => r.orderId === id)) throw conflict("This order has returns. Delete them first, or cancel the order instead.", "HAS_HISTORY");
    if (w.reimbursements.some((r) => r.orderId === id) || w.expenses.some((e) => e.orderId === id)) throw conflict("This order has linked reimbursements or expenses. Unlink them first.", "HAS_HISTORY");
    if (o.settlementId) throw conflict("This order is part of a settlement. Remove it from the settlement first.", "HAS_HISTORY");
    if (o.status !== "CANCELLED") for (const i of o.items) await giveBack(tx, w, o, i, "Order deleted");
    for (const i of o.items) await syncNumbers(tx, w, o, i.id, 0, "Order deleted");
    await remove(OrderModel, id, tx);
    await log(tx, actor, "DELETED", "Order", id, `Deleted order ${o.amazonOrderId}`, o);
  });
}

/** Changes only the Amazon payment details and actual fees. Used by the amounts import. */
export async function setOrderAmounts(actor: Actor, amazonOrderId: string, patch: {
  amazonAmountReceived?: string | null; amazonShippingCost?: string; taxPaidOverride?: string | null; fees?: { sku: string; actualFee: string }[];
}) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const o = w.orders.find((x) => x.amazonOrderId === amazonOrderId);
    if (!o) throw notFound(`Order ${amazonOrderId}`);
    const { fees = [], ...money } = patch;
    const items = o.items.map((i) => ({ ...i }));
    for (const f of fees) {
      const v = w.variants.find((x) => x.sku === f.sku.toUpperCase());
      const matching = items.filter((x) => x.variantId === v?.id);
      if (matching.length !== 1) throw badRequest(matching.length ? `${amazonOrderId} has ${f.sku} on several lines. Enter its fee on the order instead.` : `${amazonOrderId} has no line for SKU ${f.sku}.`);
      matching[0]!.actualFee = f.actualFee;
    }
    const saved = await update<Order>(OrderModel, o.id, { ...money, items }, tx);
    await log(tx, actor, "UPDATED", "Order", o.id, `Updated Amazon amounts on order ${amazonOrderId}`, o, saved);
    return saved;
  });
}

// ───────────── Returns ─────────────

export const returnInput = z.object({
  reference, orderItemId: text("Order item"), returnDate: day, quantity: qty,
  status: z.enum(["RETURN_REQUESTED", "RETURN_APPROVED", "RETURN_IN_TRANSIT", "RETURN_RECEIVED", "REFUND_PENDING", "REFUNDED", "REFUNDED_NOT_RETURNED", "RETURN_REJECTED"]),
  receivedDate: dayOrNull,
  condition: z.preprocess((v) => v || null, z.enum(["UNDER_INSPECTION", "SELLABLE", "OPENED_USED", "DAMAGED", "MISSING_PARTS"]).nullable()),
  refundAmount: moneyOrNull, returnFees: money, stockApproved: z.boolean().default(false), restockQuantity: qty0.default(0),
  restockLocation: location.default("AMAZON"), notes: textOrNull,
}).transform((r) => ({
  ...r,
  condition: r.receivedDate ? (r.condition ?? ("UNDER_INSPECTION" as const)) : null,
  restockQuantity: r.stockApproved ? r.restockQuantity : 0,
})).superRefine((r, ctx) => {
  const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (r.status === "RETURN_RECEIVED" && !r.receivedDate) bad("receivedDate", "Enter the date the product arrived");
  if (r.status === "REFUNDED_NOT_RETURNED" && r.receivedDate) bad("receivedDate", "Leave this blank when the product was never returned");
  if (r.receivedDate && r.receivedDate < r.returnDate) bad("receivedDate", "This can't be before the return date");
  if (["RETURN_REQUESTED", "RETURN_APPROVED", "RETURN_IN_TRANSIT"].includes(r.status) && r.receivedDate) bad("status", "The product has arrived, so choose Return Received or a refund status");
  if (r.stockApproved) {
    if (!isPhysicallyBack(r)) bad("stockApproved", "Stock can only be approved after the product has arrived");
    if (r.condition === "UNDER_INSPECTION") bad("condition", "Finish the inspection before approving stock");
    if (r.restockQuantity > r.quantity) bad("restockQuantity", "This can't be more than the returned quantity");
    if (r.restockQuantity > 0 && (r.condition === "DAMAGED" || r.condition === "MISSING_PARTS")) bad("restockQuantity", "Damaged or incomplete units can't go back into sellable stock");
  }
});
export type ReturnInput = z.infer<typeof returnInput>;

/** Net units this return has put back, per layer and place. */
const restocked = (w: World, returnId: string) => {
  const m = new Map<string, Allocation & { location: "OWN" | "AMAZON"; variantId: string }>();
  for (const t of w.txns.filter((x) => x.refType === "RETURN" && x.refId === returnId)) {
    const k = `${t.location}|${layerId(t)}`;
    const cur = m.get(k) ?? { purchaseLineId: t.purchaseLineId, dispatchLineId: t.dispatchLineId, location: t.location, variantId: t.variantId, quantity: 0 };
    cur.quantity += t.quantity;
    m.set(k, cur);
  }
  return [...m.values()].filter((x) => x.quantity !== 0);
};

/** Makes the stock ledger match what was approved. Stock restored to my location loses its dispatch shipping. */
async function syncRestock(tx: Tx, w: World, item: OrderItem, r: Return) {
  const now = restocked(w, r.id);
  const have = now.reduce((n, x) => n + x.quantity, 0);
  const want = r.stockApproved ? r.restockQuantity : 0;
  if (have === want && now.every((x) => x.location === r.restockLocation)) return;
  const base = { date: r.receivedDate ?? r.returnDate, variantId: item.variantId, refType: "RETURN", refId: r.id, refLabel: r.reference };
  for (const x of now) await post(tx, w, { ...base, type: "RETURN_RESTOCK_REVERSAL", location: x.location, purchaseLineId: x.purchaseLineId, dispatchLineId: x.dispatchLineId, quantity: -x.quantity, note: "Correction after edit" });
  if (want === 0) return;
  // Restocks to my location carry no dispatch line, so match them back by batch.
  const others = w.returns.filter((x) => x.orderItemId === item.id && x.id !== r.id).flatMap((x) => restocked(w, x.id)).map((x) => ({
    ...x, dispatchLineId: x.dispatchLineId ?? item.allocations.find((a) => a.purchaseLineId === x.purchaseLineId)?.dispatchLineId ?? null,
  }));
  for (const a of restockLayers(item.allocations, others, want))
    await post(tx, w, { ...base, type: "RETURN_RESTOCK", location: r.restockLocation, purchaseLineId: a.purchaseLineId, dispatchLineId: r.restockLocation === "OWN" ? null : a.dispatchLineId, quantity: a.quantity });
}

export async function saveReturnTx(tx: Tx, actor: Actor, id: string | null, input: ReturnInput): Promise<Return> {
  const w = await loadWorld(tx);
  const before = id ? w.returns.find((r) => r.id === id) : undefined;
  if (id && !before) throw notFound("Return");
  if (before && before.orderItemId !== input.orderItemId) throw badRequest("A return can't be moved to another order. Delete it and add a new one.");
  const order = w.orders.find((o) => o.items.some((i) => i.id === input.orderItemId));
  const item = order?.items.find((i) => i.id === input.orderItemId);
  if (!order || !item) throw notFound("Order");
  if (order.status === "CANCELLED") throw conflict("This order is cancelled, so it can't have a return.");
  if (input.returnDate < order.orderDate) throw badRequest("The return date can't be before the order date.");
  if (input.restockQuantity > 0 && input.restockLocation === "AMAZON" && order.shipFrom === "OWN")
    throw badRequest("This order was sent from your location, so its return goes back to your location.");
  if (input.status !== "RETURN_REJECTED") {
    const others = w.returns.filter((r) => r.orderItemId === item.id && r.id !== id && r.status !== "RETURN_REJECTED").reduce((n, r) => n + r.quantity, 0);
    if (others + input.quantity > item.quantity)
      throw conflict(`Only ${item.quantity - others} of ${item.quantity} units on this line can still be returned.`, "TOO_MANY_RETURNED");
    if (input.refundAmount !== null && D(input.refundAmount).gt(D(item.unitPrice).times(input.quantity)))
      throw badRequest("The refund is more than the price of the returned units. Put extra costs in Return fees.");
  }
  const ref = await claimReference(tx, ReturnModel, "RET", input.reference, id ?? undefined);
  const data = { ...input, reference: ref, orderId: order.id, approvedAt: input.stockApproved ? (before?.approvedAt ?? new Date()) : null };
  const saved = id ? await update<Return>(ReturnModel, id, data, tx) : await insert<Return>(ReturnModel, data, tx);
  const original = before ? structuredClone(before) : null;
  if (before) Object.assign(before, structuredClone(saved));
  else w.returns.push(saved);

  await syncRestock(tx, w, item, saved);
  await syncNumbers(tx, w, order, item.id, wantedNumbers(w, order, item.id), `${ref}: product ${isPhysicallyBack(saved) ? "received back" : "return updated"}`);
  if (saved.status === "REFUNDED_NOT_RETURNED") await noteKeptNumbers(tx, w, order, item.id, saved.quantity, ref);

  const sku = w.variants.find((v) => v.id === item.variantId)?.sku;
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Return", saved.id, `${id ? "Edited" : "Recorded"} return ${ref}: ${saved.quantity} × ${sku} from order ${order.amazonOrderId}`, original, saved);
  return saved;
}
export const saveReturn = (actor: Actor, id: string | null, input: ReturnInput) => transaction((tx) => saveReturnTx(tx, actor, id, input));

export async function deleteReturn(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const r = w.returns.find((x) => x.id === id);
    if (!r) throw notFound("Return");
    const order = w.orders.find((o) => o.id === r.orderId)!;
    const item = order.items.find((i) => i.id === r.orderItemId)!;
    await syncRestock(tx, w, item, { ...r, stockApproved: false, restockQuantity: 0 });
    w.returns = w.returns.filter((x) => x.id !== id);
    await syncNumbers(tx, w, order, item.id, wantedNumbers(w, order, item.id), `${r.reference} deleted`);
    await remove(ReturnModel, id, tx);
    await log(tx, actor, "DELETED", "Return", id, `Deleted return ${r.reference}`, r);
  });
}
