/** The 13 calculations named in the brief, run through the real services and a real database. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadWorld } from "../src/db/repo.js";
import { D, splitAmount, sum } from "../src/domain/money.js";
import type { PurchaseBatch, Variant } from "../src/domain/types.js";
import { adjustmentInput, createAdjustment } from "../src/services/adjustments.js";
import { deleteSettlement, expenseInput, saveExpense } from "../src/services/finance.js";
import { batchInput, deleteDispatch, saveBatch } from "../src/services/purchasing.js";
import { deleteReturn, orderInput, saveOrder, saveReturn } from "../src/services/sales.js";
import { pnlView } from "../src/services/views.js";
import { actor, BRIEF, buy, catalogue, claim, close, giveBack, ledger, numbersOf, open, orderBody, pay, returnBody, sell, send, settle, stock, wipe } from "./helpers.js";

let v: Record<string, Variant>;
let b: PurchaseBatch;
const n = (x: any) => Number(D(x).toFixed(4));
beforeAll(open);
afterAll(close);
beforeEach(async () => { await wipe(); v = await catalogue(); b = await buy(v, BRIEF); });
const lineOf = (batch: PurchaseBatch, sku: string) => batch.lines.find((l) => l.variantId === v[sku]!.id)!.id;
const everythingToAmazon = () => send(b, v, { "AIR-11": 20, "AIR-13": 7, "PRO-11": 10, "PRO-13": 13 }, "0");
const line = async (orderId: string, i = 0) => (await ledger()).orders.get(orderId)!.lines[i]!;

describe("1–2. Purchase cost and import duty allocation", () => {
  it("spreads ₹2,000 shipping and ₹3,000 duty over 50 units as ₹100 each", async () => {
    const l = await ledger();
    expect(n(l.costs.acquisition(lineOf(b, "AIR-11")))).toBe(400);
    expect(n(l.costs.acquisition(lineOf(b, "PRO-13")))).toBe(500);
  });
  it("keeps the first batch's cost when a later batch is bought", async () => {
    const b2 = await buy(v, { "AIR-11": [10, "500"] }, { shippingTotal: "1000", dutiesTotal: "0", purchaseDate: "2026-04-01", receivedDate: "2026-04-02" });
    const l = await ledger();
    expect(n(l.costs.acquisition(lineOf(b, "AIR-11")))).toBe(400);
    expect(n(l.costs.acquisition(lineOf(b2, "AIR-11")))).toBe(600);
    expect([b.reference, b2.reference]).toEqual(["ALI-001", "ALI-002"]);
  });
  it("adds no stock until the batch arrives", async () => {
    await buy(v, { "AIR-11": [10, "500"] }, { receivedDate: null });
    expect((await stock("AIR-11")).own).toBe(20);
  });
  it("refuses a repeated batch reference", async () => {
    await expect(buy(v, { "AIR-11": [1, "1"] }, { reference: "ali-001" })).rejects.toThrow("already used");
  });
  it("splits any amount without losing a paisa", () => {
    const parts = splitAmount("100", [1, 1, 1]);
    expect(parts.map((p) => p.toFixed(2))).toEqual(["33.34", "33.33", "33.33"]);
    expect(sum(splitAmount("-0.05", [3, 1, 9])).toFixed(2)).toBe("-0.05");
  });
});

describe("3–4. Partial and repeated dispatches", () => {
  it("charges ₹1,000 over the 40 units sent and nothing to the 10 kept", async () => {
    const d1 = await send(b, v, { "AIR-11": 16, "AIR-13": 6, "PRO-11": 8, "PRO-13": 10 });
    const l = await ledger();
    const line1 = d1.lines.find((x) => x.variantId === v["AIR-11"]!.id)!;
    expect(n(l.costs.unit(line1.purchaseLineId, line1.id))).toBe(425);
    expect(n(l.costs.unit(line1.purchaseLineId, null))).toBe(400);
  });
  it("gives a second dispatch its own shipping and never double counts the batch", async () => {
    await send(b, v, { "AIR-11": 16, "AIR-13": 6, "PRO-11": 8, "PRO-13": 10 });
    const before = await ledger();
    const d2 = await send(b, v, { "AIR-11": 4, "AIR-13": 1, "PRO-11": 2, "PRO-13": 3 }, "500", { dispatchDate: "2026-02-15" });
    const l = await ledger();
    const x = d2.lines[0]!;
    expect(n(l.costs.unit(x.purchaseLineId, x.id))).toBe(450);
    const value = (z: typeof l) => z.costs.value(z.w.txns);
    // 20×300 + 7×350 + 10×320 + 13×400 = 16,850, plus 5,000 shared, plus dispatch shipping.
    expect(n(value(before))).toBe(16850 + 5000 + 1000);
    expect(n(value(l))).toBe(16850 + 5000 + 1500);
  });
  it("can't send more than is at my location", async () => {
    await expect(send(b, v, { "AIR-13": 8 })).rejects.toThrow("7 available, 8 needed");
    expect(await stock("AIR-13")).toEqual({ own: 7, amazon: 0 });
  });
});

describe("5. Inventory updates", () => {
  it("moves units from my location to Amazon to sold", async () => {
    await send(b, v, { "AIR-11": 16 });
    expect(await stock("AIR-11")).toEqual({ own: 4, amazon: 16 });
    await sell(v, [["AIR-11", 3]]);
    expect(await stock("AIR-11")).toEqual({ own: 4, amazon: 13 });
  });
  it("rolls everything back when one product in an order is short", async () => {
    await send(b, v, { "AIR-11": 5, "PRO-13": 1 });
    await expect(sell(v, [["AIR-11", 1], ["PRO-13", 2]])).rejects.toThrow("Not enough PRO-13");
    expect((await stock("AIR-11")).amazon).toBe(5);
    const w = await loadWorld();
    expect([w.orders.length, w.numbers.length]).toEqual([0, 0]);
  });
  it("never sells the last unit twice when two orders arrive together", async () => {
    await send(b, v, { "AIR-11": 1 });
    const r = await Promise.allSettled([sell(v, [["AIR-11", 1]]), sell(v, [["AIR-11", 1]]), sell(v, [["AIR-11", 1]])]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect((await stock("AIR-11")).amazon).toBe(0);
  });
  it("uses the oldest dispatch first and keeps that cost", async () => {
    await send(b, v, { "AIR-11": 2 }, "20");
    await send(b, v, { "AIR-11": 2 }, "200", { dispatchDate: "2026-01-20" });
    const o = await sell(v, [["AIR-11", 3]]);
    expect(n((await line(o.id)).productCost)).toBe(410 + 410 + 500);
  });
  it("counts units Amazon never received as a stock loss at cost", async () => {
    const d = await send(b, v, { "AIR-11": 10 }, "0");
    const lines = d.lines.map((x) => ({ purchaseLineId: x.purchaseLineId, quantity: 10, receivedQuantity: 9 }));
    await send(b, v, {}, "0", { receivedDate: "2026-01-20", lines }, d.id);
    expect((await stock("AIR-11")).amazon).toBe(9);
    expect(n(pnlView(await ledger(), "month", null, null).totals.stockLosses)).toBe(400);
  });
  it("cancelling an order puts stock back and frees its numbers", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 2]], { status: "IN_TRANSIT", deliveryDate: null });
    await saveOrder(actor, o.id, orderInput.parse({ ...o, status: "CANCELLED" }));
    expect((await stock("AIR-11")).amazon).toBe(20);
    expect(await numbersOf(o.items[0]!.id)).toEqual([]);
    expect(n((await ledger()).orders.get(o.id)!.totalBusiness)).toBe(0);
  });
  it("only goes below zero with an authorised adjustment", async () => {
    const a = { date: "2026-02-01", kind: "DECREASE", location: "OWN", purchaseLineId: lineOf(b, "AIR-13"), quantity: 8, reason: "Count" };
    await expect(createAdjustment(actor, adjustmentInput.parse(a))).rejects.toThrow("Not enough stock");
    await createAdjustment(actor, adjustmentInput.parse({ ...a, allowNegative: true }));
    expect((await stock("AIR-13")).own).toBe(-1);
  });
  it("protects purchases and dispatches that later records depend on", async () => {
    const d = await everythingToAmazon();
    await sell(v, [["AIR-11", 1]]);
    await expect(deleteDispatch(actor, d.id)).rejects.toThrow("already has sales");
    const body = { ...b, lines: b.lines.map((l) => (l.variantId === v["AIR-11"]!.id ? { ...l, quantity: 19 } : l)) };
    await expect(saveBatch(actor, b.id, batchInput.parse(body))).rejects.toThrow("Not enough stock");
  });
});

describe("6. Partial returns", () => {
  it("keeps only the units that were not returned in Total Sales", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 3]]);
    await giveBack(o.items[0]!.id, { returnFees: "50" });
    const l = await line(o.id);
    expect([n(l.totalBusiness), n(l.totalSales), l.keptQuantity]).toEqual([3000, 2000, 2]);
    // 2,000 sales − 2 × 400 cost − 50 return fee. The returned unit's cost went back into stock.
    expect(n(l.profit)).toBe(1150);
    expect((await stock("AIR-11")).amazon).toBe(18);
  });
  it("does not restock before inspection and approval, and never restocks damaged units", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]]);
    const id = o.items[0]!.id;
    const r = await giveBack(id, { status: "RETURN_RECEIVED", condition: null, stockApproved: false });
    expect(r.condition).toBe("UNDER_INSPECTION");
    expect((await stock("AIR-11")).amazon).toBe(19);
    expect(() => returnBody(id, { condition: "UNDER_INSPECTION" })).toThrow("Finish the inspection");
    expect(() => returnBody(id, { condition: "DAMAGED" })).toThrow("Damaged or incomplete");
    expect(() => returnBody(id, { status: "RETURN_IN_TRANSIT", receivedDate: null })).toThrow("after the product has arrived");
    await saveReturn(actor, r.id, returnBody(id));
    expect((await stock("AIR-11")).amazon).toBe(20);
    await deleteReturn(actor, r.id);
    expect((await stock("AIR-11")).amazon).toBe(19);
  });
  it("supports several returns on one line but never more than were sold", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 3]]);
    await giveBack(o.items[0]!.id);
    await giveBack(o.items[0]!.id, { quantity: 2, restockQuantity: 2 });
    expect(n((await line(o.id)).totalSales)).toBe(0);
    await expect(giveBack(o.items[0]!.id)).rejects.toThrow("Only 0 of 3");
    expect((await stock("AIR-11")).amazon).toBe(20);
  });
  it("counts the kept part of a partial refund", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]]);
    await giveBack(o.items[0]!.id, { refundAmount: "700" });
    const l = await line(o.id);
    expect([n(l.totalSales), n(l.refundRetained), n(l.profit)]).toEqual([0, 300, 300]);
  });
  it("loses the dispatch shipping when a unit comes back to my location", async () => {
    await send(b, v, { "AIR-11": 10 }, "250");
    const o = await sell(v, [["AIR-11", 1]]);
    await giveBack(o.items[0]!.id, { restockLocation: "OWN" });
    expect(await stock("AIR-11")).toEqual({ own: 11, amazon: 9 });
    expect(n((await line(o.id)).profit)).toBe(-25);
  });
  it("ignores requested and rejected returns", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]]);
    await giveBack(o.items[0]!.id, { status: "RETURN_REQUESTED", receivedDate: null, stockApproved: false });
    expect(n((await line(o.id)).totalSales)).toBe(1000);
  });
});

describe("7. Refunded without return", () => {
  it("loses the sale and the product, and keeps the number used", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]]);
    await giveBack(o.items[0]!.id, { status: "REFUNDED_NOT_RETURNED", receivedDate: null, condition: null, stockApproved: false });
    const l = await line(o.id);
    expect([n(l.totalBusiness), n(l.totalSales), n(l.profit)]).toEqual([1000, 0, -400]);
    expect((await stock("AIR-11")).amazon).toBe(19);
    expect(await numbersOf(o.items[0]!.id)).toEqual([1]);
    expect(await numbersOf((await sell(v, [["AIR-11", 1]])).items[0]!.id)).toEqual([2]);
    expect((await loadWorld()).numbers[0]!.events.map((e) => e.type)).toEqual(["ASSIGNED", "KEPT_NOT_RETURNED"]);
  });
});

describe("8. Product numbering", () => {
  it("counts up across variants and gives each unit its own number", async () => {
    await everythingToAmazon();
    const got = [];
    for (const sku of ["AIR-11", "PRO-13", "AIR-13", "PRO-11"]) got.push(...(await numbersOf((await sell(v, [[sku, 1]])).items[0]!.id)));
    expect(got).toEqual([1, 2, 3, 4]);
    const o = await sell(v, [["AIR-11", 2], ["PRO-13", 1]]);
    expect([await numbersOf(o.items[0]!.id), await numbersOf(o.items[1]!.id)]).toEqual([[5, 6], [7]]);
  });
  it("gives a returned unit's number to the next sale and keeps the history", async () => {
    await everythingToAmazon();
    const a = await sell(v, [["AIR-11", 3]]);
    await sell(v, [["PRO-13", 1]]);
    await giveBack(a.items[0]!.id);
    expect(await numbersOf(a.items[0]!.id)).toEqual([1, 2]);
    const c = await sell(v, [["AIR-13", 2]]);
    expect(await numbersOf(c.items[0]!.id)).toEqual([3, 5]);
    const three = (await loadWorld()).numbers.find((x) => x.id === 3)!;
    expect(three.events.map((e) => e.type)).toEqual(["ASSIGNED", "RELEASED", "REASSIGNED"]);
  });
});

describe("9. Actual versus estimated fees", () => {
  it("uses the estimate until an actual fee is entered, and zero counts as actual", async () => {
    await wipe();
    v = await catalogue({ feePercent: "10", feeFixed: "50" });
    b = await buy(v, BRIEF);
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 2]]);
    expect([n((await line(o.id)).feesUsed), (await line(o.id)).feesAreEstimated]).toEqual([300, true]);
    const actual = async (fee: string) => { await saveOrder(actor, o.id, orderInput.parse({ ...o, items: [{ ...o.items[0], actualFee: fee }] })); const l = await line(o.id); return [n(l.feesUsed), l.feesAreEstimated]; };
    expect(await actual("275.50")).toEqual([275.5, false]);
    expect(await actual("0")).toEqual([0, false]);
  });
});

describe("10. Reimbursements", () => {
  it("counts once in profit, only when received, and never changes the settlement", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "1000" });
    const before = (await ledger()).moneyPosition().due;
    await claim({ orderId: o.id, status: "APPROVED", approvedAmount: "500" });
    expect(n((await line(o.id)).profit)).toBe(600);
    await claim({ orderId: o.id, includedInAmazonReceipt: true });
    const l = await ledger();
    expect(n(l.orders.get(o.id)!.profit)).toBe(1100);
    expect(n(pnlView(l, "month", null, null).totals.netProfit)).toBe(1100);
    expect(n(l.moneyPosition().due)).toBe(n(before));
  });
  it("handles refunded-not-returned claims per order", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1], ["PRO-13", 1]]);
    const body = { kind: "REFUNDED_NOT_RETURNED", orderId: o.id, amountReceived: "800" };
    await expect(claim(body)).rejects.toThrow("Record that first");
    await giveBack(o.items[1]!.id, { status: "REFUNDED_NOT_RETURNED", receivedDate: null, condition: null, stockApproved: false });
    await claim(body);
    await expect(claim(body)).rejects.toThrow("already has this claim");
    expect(() => returnBody("x")).not.toThrow();
    // The whole claim belongs to the product that never came back.
    expect([n((await line(o.id, 0)).reimbursement), n((await line(o.id, 1)).reimbursement)]).toEqual([0, 800]);
  });
});

describe("11. Settlement calculations", () => {
  it("is Amazon amount − delivery − GST, over several orders and part payments", async () => {
    await wipe();
    v = await catalogue({ gstRate: "18" });
    b = await buy(v, BRIEF);
    await everythingToAmazon();
    const o1 = await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "900", amazonShippingCost: "60" });
    const o2 = await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "900", amazonShippingCost: "60", shippingAlreadyDeducted: true });
    // GST inside ₹1,000 at 18% is ₹152.54.
    const s = await settle({ orderIds: [o1.id, o2.id] });
    const get = async () => (await ledger()).settlements.get(s.id)!;
    expect(n((await get()).due)).toBe(900 - 60 - 152.54 + (900 - 152.54));
    await pay("500", [{ settlementId: s.id, amount: "500" }]);
    await pay("300", [{ settlementId: s.id, amount: "300" }]);
    expect([n((await get()).paid), n((await get()).remaining), (await get()).state]).toEqual([800, 634.92, "PARTIAL"]);
    await expect(pay("700", [{ settlementId: s.id, amount: "700" }])).rejects.toThrow("only has ₹634.92");
    await expect(deleteSettlement(actor, s.id)).rejects.toThrow("payments matched");
    // Counted once: through the settlement, not again through the orders.
    const p = (await ledger()).moneyPosition();
    expect([n(p.amazonReceived), n(p.owed)]).toEqual([1800, 634.92]);
  });
  it("lets one payment cover several settlements and keeps the rest as credit", async () => {
    await everythingToAmazon();
    const s = [];
    for (let i = 0; i < 2; i++) s.push(await settle({ orderIds: [(await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "500" })).id] }));
    await pay("1200", s.map((x) => ({ settlementId: x.id, amount: "500" })));
    const p = (await ledger()).moneyPosition();
    expect([n(p.unallocated), n(p.owed), p.openSettlements]).toEqual([200, -200, 0]);
  });
  it("uses the typed statement for a period, and an order can't be settled twice", async () => {
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "900" });
    const period = { kind: "PERIOD", periodStart: "2026-02-01", periodEnd: "2026-02-14", amazonAmount: "5000", shippingCost: "200", gst: "700", orderIds: [o.id] };
    const s = await settle(period);
    const l = await ledger();
    expect(n(l.settlements.get(s.id)!.due)).toBe(4100);
    expect(n(l.moneyPosition().amazonReceived)).toBe(5000);
    await expect(settle({ orderIds: [o.id] })).rejects.toThrow("only be settled once");
  });
  it("owes nothing for orders Amazon has not paid", async () => {
    await everythingToAmazon();
    await sell(v, [["AIR-11", 1]], { amazonShippingCost: "60" });
    expect(n((await ledger()).moneyPosition().owed)).toBe(0);
  });
});

describe("12. Manual GST override", () => {
  it("replaces calculated GST in both profit and settlement, and zero is respected", async () => {
    await wipe();
    v = await catalogue({ gstRate: "18" });
    b = await buy(v, BRIEF);
    await everythingToAmazon();
    const o = await sell(v, [["AIR-11", 1]], { amazonAmountReceived: "900" });
    const run = async (taxPaidOverride: string | null) => {
      await saveOrder(actor, o.id, orderInput.parse({ ...o, taxPaidOverride }));
      const l = await ledger();
      return [n(l.orders.get(o.id)!.profit), n(l.due(l.w.orders[0]!))];
    };
    expect(await run(null)).toEqual([447.46, 747.46]);
    expect(await run("100")).toEqual([500, 800]);
    expect(await run("0")).toEqual([600, 900]);
  });
});

describe("13. Cumulative profit and loss", () => {
  it("adds up across periods, sources and variants", async () => {
    await everythingToAmazon();
    await sell(v, [["AIR-11", 1]], { orderDate: "2026-02-01" });
    await sell(v, [["PRO-13", 1, { packagingCost: "20", miscCost: "5" }]], { orderDate: "2026-04-02", deliveryDate: "2026-04-05", amazonShippingCost: "30" });
    const e = (x: object) => saveExpense(actor, null, expenseInput.parse({ date: "2026-03-10", category: "Advertising", description: "Ads", amountBeforeGst: "100", gst: "18", ...x }));
    await e({});
    await e({ description: "Import freight, already in batch", amountBeforeGst: "999", alreadyCounted: true });
    await expect(e({ description: "Ads again" })).rejects.toThrow("already exists");
    const p = pnlView(await ledger(), "month", null, null);
    expect(p.periods.map((r) => [r.period, n(r.netProfit), n(r.cumulative)])).toEqual([["2026-02-01", 600, 600], ["2026-03-01", -118, 482], ["2026-04-01", 445, 927]]);
    const later = pnlView(await ledger(), "week", "2026-03-15", null);
    expect([n(later.opening), n(later.closing)]).toEqual([482, 927]);
    expect(n(sum(p.byVariant.map((x) => x.netProfit)).plus(p.unassigned.netProfit))).toBe(n(p.totals.netProfit));
    const t = p.totals;
    const check = D(t.netSales).minus(t.gst).minus(t.amazonFees).minus(t.productCost).minus(t.packagingCost).minus(t.miscCost).minus(t.amazonShipping).minus(t.returnLosses).plus(t.reimbursements).minus(t.otherExpenses).minus(t.stockLosses);
    expect(n(check)).toBe(n(t.netProfit));
  });
  it("refuses a duplicate Amazon order ID", async () => {
    await everythingToAmazon();
    const body = orderBody(v, [["AIR-11", 1]]);
    await saveOrder(actor, null, body);
    await expect(saveOrder(actor, null, body)).rejects.toThrow("already exists");
  });
});
