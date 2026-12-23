import mongoose from "mongoose";
import { connect, disconnect } from "../src/db/connection.js";
import { ALL_MODELS } from "../src/db/models.js";
import { loadWorld } from "../src/db/repo.js";
import { Ledger } from "../src/domain/ledger.js";
import { saveProduct, saveVariant, variantInput } from "../src/services/catalogue.js";
import * as F from "../src/services/finance.js";
import * as P from "../src/services/purchasing.js";
import * as S from "../src/services/sales.js";
import type { PurchaseBatch, Variant } from "../src/domain/types.js";
import { stockLayers } from "../src/domain/inventory.js";

export const actor = { id: "t", name: "Test", role: "OWNER" as const };
export async function open() {
  if (!process.env.MONGODB_DB?.endsWith("_test")) throw new Error("Tests must use the test database");
  await connect();
}
export async function close() { await mongoose.connection.db!.dropDatabase(); await disconnect(); }
export async function wipe() { for (const m of ALL_MODELS) if (m.modelName !== "Lock") await m.deleteMany({}); }

export const ledger = async (now = "2026-06-30") => new Ledger(await loadWorld(), now);
export async function stock(sku: string) {
  const w = await loadWorld();
  const v = w.variants.find((x) => x.sku === sku)!;
  const at = (loc: string) => stockLayers(w.txns).filter((l) => l.variantId === v.id && l.location === loc).reduce((n, l) => n + l.quantity, 0);
  return { own: at("OWN"), amazon: at("AMAZON") };
}

/** Four variants at 100% simple prices: 1000 each, no GST, no estimated fee unless given. */
export async function catalogue(over: object = {}) {
  const p = await saveProduct(actor, null, { name: "Screen protector", description: null });
  const out: Record<string, Variant> = {};
  for (const sku of ["AIR-11", "AIR-13", "PRO-11", "PRO-13"])
    out[sku] = (await saveVariant(actor, p.id, null, variantInput.parse({ name: sku, sku, sellingPrice: "1000", feePercent: "0", feeFixed: "0", gstRate: "0", packagingCost: "0", ...over }))) as Variant;
  return out;
}
export const buy = (v: Record<string, Variant>, lines: Record<string, [number, string]>, over: object = {}) =>
  P.saveBatch(actor, null, P.batchInput.parse({ purchaseDate: "2026-01-01", receivedDate: "2026-01-10", supplierName: "S", shippingTotal: "2000", dutiesTotal: "3000",
    lines: Object.entries(lines).map(([s, [quantity, unitCost]]) => ({ variantId: v[s]!.id, quantity, unitCost })), ...over }));
export const BRIEF = { "AIR-11": [20, "300"], "AIR-13": [7, "350"], "PRO-11": [10, "320"], "PRO-13": [13, "400"] } as Record<string, [number, string]>;
export const send = (b: PurchaseBatch, v: Record<string, Variant>, lines: Record<string, number>, shippingTotal = "1000", over: object = {}, id: string | null = null) =>
  P.saveDispatch(actor, id, P.dispatchInput.parse({ dispatchDate: "2026-01-15", shippingTotal, receivedDate: null, lines: Object.entries(lines).map(([s, quantity]) => ({ purchaseLineId: b.lines.find((l) => l.variantId === v[s]!.id)!.id, quantity, receivedQuantity: null })), ...over }));
let seq = 0;
export const orderBody = (v: Record<string, Variant>, items: [string, number, object?][], over: object = {}) => S.orderInput.parse({
  amazonOrderId: `T-${++seq}`, orderDate: "2026-02-01", status: "DELIVERED", deliveryDate: "2026-02-04",
  items: items.map(([s, quantity, x]) => ({ id: null, variantId: v[s]!.id, quantity, unitPrice: "1000", ...x })), ...over });
export const sell = (v: Record<string, Variant>, items: [string, number, object?][], over: object = {}) => S.saveOrder(actor, null, orderBody(v, items, over));
export const returnBody = (orderItemId: string, x: object = {}) => S.returnInput.parse({ orderItemId, returnDate: "2026-02-10", quantity: 1, status: "REFUNDED", receivedDate: "2026-02-14", condition: "SELLABLE", stockApproved: true, restockQuantity: 1, ...x });
export const giveBack = (orderItemId: string, x: object = {}) => S.saveReturn(actor, null, returnBody(orderItemId, x));
export const settle = (x: object) => F.saveSettlement(actor, null, F.settlementInput.parse({ kind: "ORDERS", date: "2026-03-01", ...x }));
export const pay = (amount: string, allocations: { settlementId: string; amount: string }[] = []) => F.savePayment(actor, null, F.paymentInput.parse({ date: "2026-03-05", amount, allocations }));
export const claim = (x: object) => F.saveReimbursement(actor, null, F.reimbursementInput.parse({ kind: "OTHER", claimDate: "2026-03-01", reason: "Test", claimAmount: "500", amountReceived: "500", receivedDate: "2026-03-10", status: "RECEIVED", ...x }));
export const numbersOf = async (itemId: string) => (await loadWorld()).numbers.filter((n) => n.orderItemId === itemId && n.status === "ACTIVE").map((n) => n.id);
