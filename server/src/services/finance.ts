import { z } from "zod";
import { transaction, type Tx } from "../db/connection.js";
import * as M from "../db/models.js";
import { insert, loadWorld, remove, update } from "../db/repo.js";
import { Ledger } from "../domain/ledger.js";
import { D, sum } from "../domain/money.js";
import type { Expense, Reimbursement, Settlement, TaxRecord, UnclePayment, World } from "../domain/types.js";
import { AppError, badRequest, conflict, notFound } from "../lib/errors.js";
import { day, dayOrNull, idOrNull, money, moneyOrNull, reference, signedMoneyOrNull, signedMoney, text, textOrNull } from "../lib/validation.js";
import { claimReference, log, type Actor } from "./common.js";

const find = <T extends { id: string }>(rows: T[], id: string | null, what: string): T | undefined => {
  if (!id) return undefined;
  const r = rows.find((x) => x.id === id);
  if (!r) throw notFound(what);
  return r;
};

// ───────────── Settlements ─────────────

export const settlementInput = z.object({
  reference, kind: z.enum(["ORDERS", "PERIOD"]), date: day, periodStart: dayOrNull, periodEnd: dayOrNull, amazonAmount: signedMoneyOrNull,
  shippingCost: moneyOrNull, shippingAlreadyDeducted: z.boolean().default(false), gst: moneyOrNull, taxPaidOverride: moneyOrNull, notes: textOrNull,
  orderIds: z.array(z.string()).default([]),
}).refine((s) => s.kind !== "ORDERS" || s.orderIds.length > 0, { path: ["orderIds"], error: "Choose at least one order" })
  .refine((s) => s.kind !== "PERIOD" || (s.periodStart && s.periodEnd), { path: ["periodStart"], error: "Enter the start and end of the period" })
  .refine((s) => !s.periodStart || !s.periodEnd || s.periodEnd >= s.periodStart, { path: ["periodEnd"], error: "The period can't end before it starts" })
  // Order-based totals always come from the orders, so typed totals are dropped.
  .transform((s) => (s.kind === "ORDERS" ? { ...s, amazonAmount: null, shippingCost: null, gst: null, taxPaidOverride: null, shippingAlreadyDeducted: false } : s));
export type SettlementInput = z.infer<typeof settlementInput>;

export async function saveSettlementTx(tx: Tx, actor: Actor, id: string | null, input: SettlementInput): Promise<Settlement> {
  const w = await loadWorld(tx);
  const before = find(w.settlements, id, "Settlement");
  const { orderIds, ...rest } = input;
  for (const oid of orderIds) {
    const o = w.orders.find((x) => x.id === oid);
    if (!o) throw badRequest("One of the orders no longer exists.");
    if (o.settlementId && o.settlementId !== id) {
      const s = w.settlements.find((x) => x.id === o.settlementId);
      throw conflict(`Order ${o.amazonOrderId} is already in settlement ${s?.reference}. An order can only be settled once.`, "ORDER_ALREADY_SETTLED");
    }
  }
  const ref = await claimReference(tx, M.Settlement, "SET", input.reference, id ?? undefined);
  const saved = id ? await update<Settlement>(M.Settlement, id, { ...rest, reference: ref }, tx) : await insert<Settlement>(M.Settlement, { ...rest, reference: ref }, tx);
  await M.Order.updateMany({ settlementId: saved.id, _id: { $nin: orderIds } }, { $set: { settlementId: null } }, { session: tx });
  await M.Order.updateMany({ _id: { $in: orderIds } }, { $set: { settlementId: saved.id } }, { session: tx });
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Settlement", saved.id, `${id ? "Edited" : "Recorded"} settlement ${ref} (${orderIds.length} order${orderIds.length === 1 ? "" : "s"})`, before ?? null, { ...saved, orderIds });
  return saved;
}
export const saveSettlement = (actor: Actor, id: string | null, input: SettlementInput) => transaction((tx) => saveSettlementTx(tx, actor, id, input));

export async function deleteSettlement(actor: Actor, id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const s = find(w.settlements, id, "Settlement")!;
    if (w.payments.some((p) => p.allocations.some((a) => a.settlementId === id))) throw conflict(`${s.reference} has payments matched to it. Remove them first.`, "HAS_HISTORY");
    await M.Order.updateMany({ settlementId: id }, { $set: { settlementId: null } }, { session: tx });
    await M.Reimbursement.updateMany({ settlementId: id }, { $set: { settlementId: null } }, { session: tx });
    await remove(M.Settlement, id, tx);
    await log(tx, actor, "DELETED", "Settlement", id, `Deleted settlement ${s.reference}`, s);
  });
}

// ───────────── Payments from uncle ─────────────

export const paymentInput = z.object({
  reference, date: day, amount: money, method: textOrNull, notes: textOrNull,
  allocations: z.array(z.object({ settlementId: z.string(), amount: money })).default([]),
}).transform((p) => ({ ...p, allocations: p.allocations.filter((a) => !D(a.amount).isZero()) }))
  .refine((p) => D(p.amount).gt(0), { path: ["amount"], error: "Enter the amount you received" })
  .refine((p) => sum(p.allocations.map((a) => a.amount)).lte(D(p.amount)), { path: ["allocations"], error: "You matched more than the payment amount" })
  .refine((p) => new Set(p.allocations.map((a) => a.settlementId)).size === p.allocations.length, { path: ["allocations"], error: "Each settlement can appear only once" });
export type PaymentInput = z.infer<typeof paymentInput>;

export async function savePaymentTx(tx: Tx, actor: Actor, id: string | null, input: PaymentInput): Promise<UnclePayment> {
  const w = await loadWorld(tx);
  const before = find(w.payments, id, "Payment");
  const ledger = new Ledger({ ...w, payments: w.payments.filter((p) => p.id !== id) });
  for (const a of input.allocations) {
    const s = find(w.settlements, a.settlementId, "Settlement")!;
    const remaining = ledger.settlements.get(s.id)!.remaining;
    if (D(a.amount).gt(remaining)) throw conflict(`${s.reference} only has ₹${remaining.toFixed(2)} outstanding. Leave the extra unmatched to keep it as credit.`, "OVER_ALLOCATED");
  }
  const ref = await claimReference(tx, M.UnclePayment, "PAY", input.reference, id ?? undefined);
  const data = { ...input, reference: ref };
  const saved = id ? await update<UnclePayment>(M.UnclePayment, id, data, tx) : await insert<UnclePayment>(M.UnclePayment, data, tx);
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Payment", saved.id, `${id ? "Edited" : "Received"} payment ${ref} of ₹${D(input.amount).toFixed(2)} from ${w.settings.uncleName}`, before ?? null, saved);
  return saved;
}
export const savePayment = (actor: Actor, id: string | null, input: PaymentInput) => transaction((tx) => savePaymentTx(tx, actor, id, input));

// ───────────── Reimbursements ─────────────

export const reimbursementInput = z.object({
  reference, kind: z.enum(["REFUNDED_NOT_RETURNED", "LOST_OR_DAMAGED", "OTHER"]).default("OTHER"), orderId: idOrNull, variantId: idOrNull, claimDate: day, reason: text("Reason"), claimAmount: money, approvedAmount: moneyOrNull,
  amountReceived: moneyOrNull, receivedDate: dayOrNull, status: z.enum(["CLAIMED", "PENDING", "APPROVED", "RECEIVED", "REJECTED"]),
  includedInAmazonReceipt: z.boolean().default(false), settlementId: idOrNull, notes: textOrNull,
}).superRefine((r, ctx) => {
  if (r.kind === "REFUNDED_NOT_RETURNED" && !r.orderId) ctx.addIssue({ code: "custom", path: ["orderId"], message: "Choose the order. These claims are made per order." });
  if (r.status !== "RECEIVED") return;
  if (r.amountReceived === null) ctx.addIssue({ code: "custom", path: ["amountReceived"], message: "Enter the amount received" });
  if (!r.receivedDate) ctx.addIssue({ code: "custom", path: ["receivedDate"], message: "Enter the date it was received" });
});
export type ReimbursementInput = z.infer<typeof reimbursementInput>;

export async function saveReimbursementTx(tx: Tx, actor: Actor, id: string | null, input: ReimbursementInput): Promise<Reimbursement> {
  const w = await loadWorld(tx);
  const before = find(w.reimbursements, id, "Reimbursement");
  const order = find(w.orders, input.orderId, "Order");
  find(w.variants, input.variantId, "Product");
  find(w.settlements, input.settlementId, "Settlement");
  if (order && input.variantId && !order.items.some((i) => i.variantId === input.variantId)) throw badRequest("That product is not on the chosen order.");
  if (order && input.kind === "REFUNDED_NOT_RETURNED") {
    if (!w.returns.some((r) => r.orderId === order.id && r.status === "REFUNDED_NOT_RETURNED"))
      throw badRequest(`Order ${order.amazonOrderId} has no return marked "Refunded, product not returned". Record that first.`);
    const twin = w.reimbursements.find((r) => r.id !== id && r.orderId === order.id && r.kind === "REFUNDED_NOT_RETURNED" && r.status !== "REJECTED");
    if (twin && input.status !== "REJECTED") throw conflict(`Order ${order.amazonOrderId} already has this claim: ${twin.reference}. Update that one instead.`, "DUPLICATE_CLAIM");
    input = { ...input, variantId: null };
  }
  const ref = await claimReference(tx, M.Reimbursement, "RMB", input.reference, id ?? undefined);
  const data = { ...input, reference: ref, settlementId: input.includedInAmazonReceipt ? input.settlementId : null };
  const saved = id ? await update<Reimbursement>(M.Reimbursement, id, data, tx) : await insert<Reimbursement>(M.Reimbursement, data, tx);
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Reimbursement", saved.id, `${id ? "Edited" : "Recorded"} reimbursement ${ref} (${saved.status.toLowerCase()})`, before ?? null, saved);
  return saved;
}
export const saveReimbursement = (actor: Actor, id: string | null, input: ReimbursementInput) => transaction((tx) => saveReimbursementTx(tx, actor, id, input));

// ───────────── Expenses ─────────────

export const expenseInput = z.object({
  date: day, category: text("Category"), description: text("Description"), orderId: idOrNull, batchId: idOrNull, amountBeforeGst: money, gst: money,
  paidBy: textOrNull, alreadyCounted: z.boolean().default(false), notes: textOrNull, confirm: z.boolean().default(false),
}).transform((e) => ({ ...e, totalPaid: D(e.amountBeforeGst).plus(D(e.gst)).toFixed(2) }))
  .refine((e) => D(e.totalPaid).gt(0), { path: ["amountBeforeGst"], error: "Enter an amount" });
export type ExpenseInput = z.infer<typeof expenseInput>;

/** Reasons this expense may already be counted. The user can still confirm it is separate. */
export function expenseWarnings(w: World, id: string | null, e: Omit<ExpenseInput, "confirm">): string[] {
  if (e.alreadyCounted) return [];
  const out: string[] = [];
  const twin = w.expenses.find((x) => x.id !== id && x.date === e.date && x.category === e.category && D(x.totalPaid).eq(D(e.totalPaid)));
  if (twin) out.push(`An expense with the same date, category and amount already exists: "${twin.description}".`);
  const words = `${e.category} ${e.description}`;
  const batch = w.batches.find((b) => b.id === e.batchId);
  if (batch && /ship|freight|dut(y|ies)|custom/i.test(words) && !D(batch.shippingTotal).plus(D(batch.dutiesTotal)).isZero())
    out.push(`Purchase ${batch.reference} already includes shipping and import duties.`);
  const total = D(e.totalPaid);
  const dispatch = w.dispatches.find((d) => D(d.shippingTotal).eq(total) && d.dispatchDate === e.date);
  if (dispatch) out.push(`Dispatch ${dispatch.reference} on this date has the same shipping cost.`);
  const order = w.orders.find((o) => o.id === e.orderId);
  if (order && /packag/i.test(words) && order.items.some((i) => D(i.packagingCost).gt(0))) out.push(`Order ${order.amazonOrderId} already includes a packaging cost.`);
  return out;
}

export async function saveExpenseTx(tx: Tx, actor: Actor, id: string | null, input: ExpenseInput): Promise<Expense> {
  const w = await loadWorld(tx);
  const before = find(w.expenses, id, "Expense");
  find(w.orders, input.orderId, "Order");
  find(w.batches, input.batchId, "Purchase batch");
  const { confirm, ...data } = input;
  const warnings = confirm ? [] : expenseWarnings(w, id, data);
  if (warnings.length) throw new AppError(409, warnings.join(" "), "POSSIBLE_DUPLICATE");
  const saved = id ? await update<Expense>(M.Expense, id, data, tx) : await insert<Expense>(M.Expense, data, tx);
  await log(tx, actor, id ? "UPDATED" : "CREATED", "Expense", saved.id, `${id ? "Edited" : "Added"} expense ${saved.description}, ₹${D(saved.totalPaid).toFixed(2)}`, before ?? null, saved);
  return saved;
}
export const saveExpense = (actor: Actor, id: string | null, input: ExpenseInput) => transaction((tx) => saveExpenseTx(tx, actor, id, input));

// ───────────── Manual tax records ─────────────

export const taxInput = z.object({
  date: day, type: text("Transaction type"), referenceId: textOrNull, variantId: idOrNull, taxableValue: signedMoney, gstCollected: signedMoney, gstPaid: signedMoney,
  taxPaidOverride: moneyOrNull, notes: textOrNull,
});
export async function saveTaxRecord(actor: Actor, id: string | null, input: z.infer<typeof taxInput>) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    const before = find(w.taxRecords, id, "Tax record");
    const saved = id ? await update<TaxRecord>(M.TaxRecord, id, input, tx) : await insert<TaxRecord>(M.TaxRecord, input, tx);
    await log(tx, actor, id ? "UPDATED" : "CREATED", "Tax", saved.id, `${id ? "Edited" : "Added"} tax record: ${saved.type}`, before ?? null, saved);
    return saved;
  });
}

const SIMPLE = {
  Payment: { model: M.UnclePayment, rows: (w: World) => w.payments, label: (r: any) => `payment ${r.reference}` },
  Reimbursement: { model: M.Reimbursement, rows: (w: World) => w.reimbursements, label: (r: any) => `reimbursement ${r.reference}` },
  Expense: { model: M.Expense, rows: (w: World) => w.expenses, label: (r: any) => `expense ${r.description}` },
  Tax: { model: M.TaxRecord, rows: (w: World) => w.taxRecords, label: (r: any) => `tax record: ${r.type}` },
};
/** Deletes a record nothing else depends on. The full record stays in the activity history. */
export async function deleteSimple(actor: Actor, kind: keyof typeof SIMPLE, id: string) {
  return transaction(async (tx) => {
    const k = SIMPLE[kind];
    const row = find(k.rows(await loadWorld(tx)) as { id: string }[], id, kind)!;
    await remove(k.model, id, tx);
    await log(tx, actor, "DELETED", kind, id, `Deleted ${k.label(row)}`, row);
  });
}
