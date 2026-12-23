import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, type Tx } from "../db/connection.js";
import { Dispatch as DispatchModel, PurchaseBatch as BatchModel } from "../db/models.js";
import { insert, loadWorld, remove, update } from "../db/repo.js";
import { D } from "../domain/money.js";
import type { Dispatch, PurchaseBatch, World } from "../domain/types.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { day, dayOrNull, money, qty, qty0, reference, text, textOrNull, unitCost } from "../lib/validation.js";
import { claimReference, log, type Actor } from "./common.js";
import { erase, postTo } from "./stock.js";

const unique = <T>(xs: T[]) => new Set(xs).size === xs.length;

export const batchInput = z.object({
  reference, purchaseDate: day, receivedDate: dayOrNull, supplierName: text("Supplier name"), supplierReference: textOrNull,
  shippingTotal: money, dutiesTotal: money, gstInDuties: money, otherTotal: money, notes: textOrNull,
  lines: z.array(z.object({ variantId: text("Variant"), quantity: qty, unitCost })).min(1, "Add at least one product"),
}).refine((b) => unique(b.lines.map((l) => l.variantId)), { path: ["lines"], error: "Each variant can appear only once in a batch" })
  .refine((b) => D(b.gstInDuties).lte(D(b.dutiesTotal)), { path: ["gstInDuties"], error: "GST can't be more than the total import duties" })
  .refine((b) => !b.receivedDate || b.receivedDate >= b.purchaseDate, { path: ["receivedDate"], error: "Arrival can't be before the purchase date" });
export type BatchInput = z.infer<typeof batchInput>;

export async function saveBatchTx(tx: Tx, actor: Actor, id: string | null, input: BatchInput): Promise<PurchaseBatch> {
  const w = await loadWorld(tx);
  const before = id ? w.batches.find((b) => b.id === id) : undefined;
  if (id && !before) throw notFound("Purchase batch");
  for (const l of input.lines) if (!w.variants.some((v) => v.id === l.variantId)) throw badRequest("One of the products no longer exists.");

  const lines = input.lines.map((l) => ({ ...l, id: before?.lines.find((x) => x.variantId === l.variantId)?.id ?? randomUUID() }));
  const removed = (before?.lines ?? []).filter((l) => !lines.some((x) => x.id === l.id));
  const used = new Set([
    ...w.dispatches.flatMap((d) => d.lines.map((l) => l.purchaseLineId)),
    ...w.adjustments.map((a) => a.purchaseLineId),
    ...w.orders.flatMap((o) => o.items.flatMap((i) => i.allocations.map((a) => a.purchaseLineId))),
  ]);
  if (removed.some((l) => used.has(l.id))) throw conflict("A product you removed has already been dispatched, adjusted or sold, so it must stay in this batch.");

  const ref = await claimReference(tx, BatchModel, "ALI", input.reference, id ?? undefined);
  const data = { ...input, reference: ref, lines };
  const saved = id ? await update<PurchaseBatch>(BatchModel, id, data, tx) : await insert<PurchaseBatch>(BatchModel, data, tx);

  const receipt = (l: { id: string; variantId: string }) => ({
    date: input.receivedDate ?? before?.receivedDate ?? input.purchaseDate, type: "PURCHASE_RECEIPT" as const, location: "OWN" as const,
    variantId: l.variantId, purchaseLineId: l.id, dispatchLineId: null, refType: "BATCH", refId: saved.id, refLabel: ref,
  });
  for (const l of removed) await postTo(tx, w, 0, receipt(l));
  for (const l of lines) await postTo(tx, w, input.receivedDate ? l.quantity : 0, receipt(l));

  const units = lines.reduce((n, l) => n + l.quantity, 0);
  const costChanged = before && JSON.stringify([before.shippingTotal, before.dutiesTotal, before.otherTotal, before.lines.map((l) => [l.variantId, l.unitCost])].map(String)) !==
    JSON.stringify([saved.shippingTotal, saved.dutiesTotal, saved.otherTotal, saved.lines.map((l) => [l.variantId, l.unitCost])].map(String));
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Purchase", saved.id,
    `${id ? "Edited" : "Created"} purchase ${ref}, ${units} units${costChanged ? " (costs corrected)" : ""}`, before ?? null, saved);
  return saved;
}
export const saveBatch = (actor: Actor, id: string | null, input: BatchInput) => transaction((tx) => saveBatchTx(tx, actor, id, input));

export async function deleteBatch(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const b = w.batches.find((x) => x.id === id);
    if (!b) throw notFound("Purchase batch");
    const ids = new Set(b.lines.map((l) => l.id));
    if (w.txns.some((t) => ids.has(t.purchaseLineId) && t.refType !== "BATCH")) throw conflict(`${b.reference} has dispatches, sales or adjustments. Delete those first.`, "HAS_HISTORY");
    if (w.expenses.some((e) => e.batchId === id)) throw conflict(`${b.reference} has linked expenses. Unlink or delete them first.`, "HAS_HISTORY");
    await erase(tx, w, "BATCH", id);
    await remove(BatchModel, id, tx);
    await log(tx, actor, "DELETED", "Purchase", id, `Deleted purchase ${b.reference}`, b);
  });
}

export const dispatchInput = z.object({
  reference, dispatchDate: day, destination: textOrNull, trackingRef: textOrNull, shippingTotal: money, receivedDate: dayOrNull, notes: textOrNull,
  lines: z.array(z.object({ purchaseLineId: text("Batch"), quantity: qty, receivedQuantity: z.preprocess((v) => (v === "" ? null : (v ?? null)), qty0.nullable()) }))
    .min(1, "Choose at least one product to send"),
}).refine((d) => unique(d.lines.map((l) => l.purchaseLineId)), { path: ["lines"], error: "Each batch and product can appear only once" })
  .refine((d) => d.lines.every((l) => l.receivedQuantity === null || l.receivedQuantity <= l.quantity), { path: ["lines"], error: "Amazon can't receive more than you sent" })
  .refine((d) => d.lines.every((l) => l.receivedQuantity === null) || d.receivedDate !== null, { path: ["receivedDate"], error: "Enter the date Amazon confirmed the units" })
  .refine((d) => !d.receivedDate || d.receivedDate >= d.dispatchDate, { path: ["receivedDate"], error: "This can't be before the dispatch date" });
export type DispatchInput = z.infer<typeof dispatchInput>;

function describeDispatch(w: World, purchaseLineId: string) {
  for (const b of w.batches) {
    const line = b.lines.find((l) => l.id === purchaseLineId);
    if (line) return { batchId: b.id, variantId: line.variantId };
  }
  throw badRequest("One of the purchase batches no longer exists.");
}

export async function saveDispatchTx(tx: Tx, actor: Actor, id: string | null, input: DispatchInput): Promise<Dispatch> {
  const w = await loadWorld(tx);
  const before = id ? w.dispatches.find((d) => d.id === id) : undefined;
  if (id && !before) throw notFound("Dispatch");
  const lines = input.lines.map((l) => ({
    ...l, ...describeDispatch(w, l.purchaseLineId), id: before?.lines.find((x) => x.purchaseLineId === l.purchaseLineId)?.id ?? randomUUID(),
  }));
  const removed = (before?.lines ?? []).filter((l) => !lines.some((x) => x.id === l.id));
  if (removed.some((l) => w.txns.some((t) => t.dispatchLineId === l.id && t.refType !== "DISPATCH")))
    throw conflict("A product you removed already has sales or adjustments from this dispatch, so it must stay.");

  const ref = await claimReference(tx, DispatchModel, "DSP", input.reference, id ?? undefined);
  const data = { ...input, reference: ref, lines };
  const saved = id ? await update<Dispatch>(DispatchModel, id, data, tx) : await insert<Dispatch>(DispatchModel, data, tx);

  for (const l of [...removed.map((l) => ({ ...l, quantity: 0, receivedQuantity: null })), ...lines]) {
    const base = { variantId: l.variantId, purchaseLineId: l.purchaseLineId, refType: "DISPATCH", refId: saved.id, refLabel: ref };
    const out = { ...base, date: input.dispatchDate, type: "DISPATCH_OUT" as const, location: "OWN" as const, dispatchLineId: null };
    const inn = { ...base, date: input.dispatchDate, type: "DISPATCH_IN" as const, location: "AMAZON" as const, dispatchLineId: l.id };
    const short = { ...base, date: input.receivedDate ?? before?.receivedDate ?? input.dispatchDate, type: "DISPATCH_SHORTAGE" as const, location: "AMAZON" as const, dispatchLineId: l.id };
    const missing = l.receivedQuantity === null ? 0 : l.quantity - l.receivedQuantity;
    // Undo an old shortage before shrinking a line, so a valid edit never looks like negative stock.
    const old = before?.lines.find((x) => x.id === l.id);
    const oldMissing = old && old.receivedQuantity !== null ? old.quantity - old.receivedQuantity : 0;
    if (oldMissing !== missing) await postTo(tx, w, 0, short);
    await postTo(tx, w, -l.quantity, out);
    await postTo(tx, w, l.quantity, inn);
    await postTo(tx, w, 0 - missing, short);
  }
  const units = lines.reduce((n, l) => n + l.quantity, 0);
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Dispatch", saved.id, `${id ? "Edited" : "Recorded"} dispatch ${ref}, ${units} units to Amazon`, before ?? null, saved);
  return saved;
}
export const saveDispatch = (actor: Actor, id: string | null, input: DispatchInput) => transaction((tx) => saveDispatchTx(tx, actor, id, input));

export async function deleteDispatch(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const d = w.dispatches.find((x) => x.id === id);
    if (!d) throw notFound("Dispatch");
    const ids = new Set(d.lines.map((l) => l.id));
    if (w.txns.some((t) => t.dispatchLineId && ids.has(t.dispatchLineId) && t.refType !== "DISPATCH"))
      throw conflict(`${d.reference} already has sales or adjustments. Delete those first.`, "HAS_HISTORY");
    await erase(tx, w, "DISPATCH", id);
    await remove(DispatchModel, id, tx);
    await log(tx, actor, "DELETED", "Dispatch", id, `Deleted dispatch ${d.reference}`, d);
  });
}
