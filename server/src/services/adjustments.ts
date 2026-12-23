import { z } from "zod";
import { transaction, type Tx } from "../db/connection.js";
import { Adjustment as AdjustmentModel } from "../db/models.js";
import { insert, loadWorld, remove } from "../db/repo.js";
import type { Adjustment } from "../domain/types.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { day, idOrNull, location, qty, reference, text, textOrNull } from "../lib/validation.js";
import { claimReference, log, type Actor } from "./common.js";
import { erase, post } from "./stock.js";

export const adjustmentInput = z.object({
  reference, date: day, kind: z.enum(["INCREASE", "DECREASE", "RECALL"]), location, purchaseLineId: text("Batch"), dispatchLineId: idOrNull,
  quantity: qty, reason: text("Reason"), notes: textOrNull, allowNegative: z.boolean().default(false),
}).refine((a) => a.kind !== "RECALL" || a.location === "AMAZON", { path: ["location"], error: "Only stock at Amazon can be recalled" })
  .refine((a) => a.kind !== "RECALL" || !a.allowNegative, { path: ["allowNegative"], error: "You can't recall more units than Amazon has" });
export type AdjustmentInput = z.infer<typeof adjustmentInput>;

export async function createAdjustmentTx(tx: Tx, actor: Actor, input: AdjustmentInput): Promise<Adjustment> {
  const w = await loadWorld(tx);
  const line = w.batches.flatMap((b) => b.lines).find((l) => l.id === input.purchaseLineId);
  if (!line) throw badRequest("Choose the batch this stock belongs to.");
  const dispatchLineId = input.location === "OWN" ? null : input.dispatchLineId;
  if (input.location === "AMAZON" && !w.dispatches.some((d) => d.lines.some((l) => l.id === dispatchLineId && l.purchaseLineId === line.id)))
    throw badRequest("Choose the dispatch this Amazon stock came from.");
  const ref = await claimReference(tx, AdjustmentModel, "ADJ", input.reference);
  const saved = await insert<Adjustment>(AdjustmentModel, { ...input, dispatchLineId, reference: ref, variantId: line.variantId, createdBy: actor.name }, tx);
  const base = { date: input.date, type: "ADJUSTMENT" as const, variantId: line.variantId, purchaseLineId: line.id, refType: "ADJUSTMENT", refId: saved.id, refLabel: ref, note: input.reason };
  await post(tx, w, { ...base, location: input.location, dispatchLineId, quantity: input.kind === "INCREASE" ? input.quantity : -input.quantity }, input.allowNegative);
  if (input.kind === "RECALL") await post(tx, w, { ...base, location: "OWN", dispatchLineId: null, quantity: input.quantity });
  const sku = w.variants.find((v) => v.id === line.variantId)?.sku;
  await log(tx, actor, "CREATED", "Adjustment", saved.id, `Adjusted stock ${ref}: ${input.kind === "INCREASE" ? "+" : input.kind === "DECREASE" ? "−" : "recalled "}${input.quantity} ${sku} (${input.reason})`, null, saved);
  return saved;
}
export const createAdjustment = (actor: Actor, input: AdjustmentInput) => transaction((tx) => createAdjustmentTx(tx, actor, input));

export async function deleteAdjustment(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const a = w.adjustments.find((x) => x.id === id);
    if (!a) throw notFound("Adjustment");
    // Undoing must not leave later sales or dispatches without stock.
    for (const t of w.txns.filter((x) => x.refType === "ADJUSTMENT" && x.refId === id && x.quantity > 0)) {
      const have = w.txns.filter((x) => x.location === t.location && x.purchaseLineId === t.purchaseLineId && x.dispatchLineId === t.dispatchLineId).reduce((n, x) => n + x.quantity, 0);
      if (have < t.quantity) throw conflict("Some of this stock has since been used, so the adjustment can't be deleted.", "HAS_HISTORY");
    }
    await erase(tx, w, "ADJUSTMENT", id);
    await remove(AdjustmentModel, id, tx);
    await log(tx, actor, "DELETED", "Adjustment", id, `Deleted stock adjustment ${a.reference}`, a);
  });
}
