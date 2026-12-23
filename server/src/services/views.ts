/** Read-only views: the shapes the screens and reports use. All figures come from the domain Ledger. */
import { loadWorld } from "../db/repo.js";
import { batchSharedPerUnit, dispatchShippingPerUnit } from "../domain/costing.js";
import { stockLayers } from "../domain/inventory.js";
import { addPnl, emptyPnl, Ledger, type PnlAmounts, type PnlEvent } from "../domain/ledger.js";
import { D, Decimal, round2, sum, ZERO } from "../domain/money.js";
import { addDays, isPhysicallyBack, returnWindowEnd } from "../domain/status.js";
import type { Day, Location, Order, World } from "../domain/types.js";

export const loadLedger = async () => new Ledger(await loadWorld());

/** Decimals to fixed 2-place strings, everywhere in a structure. */
export function fixed(v: any): any {
  if (v instanceof Decimal) return v.toFixed(2);
  if (Array.isArray(v)) return v.map(fixed);
  if (v instanceof Map) return fixed(Object.fromEntries(v));
  if (v && typeof v === "object" && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fixed(x)]));
  return v;
}

const names = (w: World) => {
  const product = new Map(w.products.map((p) => [p.id, p]));
  const variant = new Map(w.variants.map((v) => [v.id, { ...v, productName: product.get(v.productId)?.name ?? "", label: v.name }]));
  return (id: string | null) => (id ? variant.get(id) : undefined);
};

// ───────────── Orders ─────────────

export function orderRows(l: Ledger) {
  const { w } = l;
  const v = names(w);
  const settlement = new Map(w.settlements.map((s) => [s.id, s]));
  return w.orders.map((o) => {
    const r = l.orders.get(o.id)!;
    const due = l.due(o);
    const s = o.settlementId ? settlement.get(o.settlementId) : undefined;
    const sr = s ? l.settlements.get(s.id)! : undefined;
    // Payments are matched to settlements, so an order shows its proportional share.
    const received = s?.kind === "ORDERS" && sr && !sr.due.isZero() ? round2(sr.paid.times(due).div(sr.due)) : null;
    const lastPayment = s ? w.payments.filter((p) => p.allocations.some((a) => a.settlementId === s.id)).map((p) => p.date).sort().at(-1) ?? null : null;
    const returns = l.returnsByOrder.get(o.id) ?? [];
    return {
      ...o,
      displayStatus: l.status(o), returnWindowEnd: returnWindowEnd(o, w.settings.returnWindowDays),
      gstCalculated: r.gstCalculated, gstUsed: r.gstUsed, gstOverridden: r.gstOverridden,
      totalBusiness: r.totalBusiness, totalSales: r.totalSales, feesUsed: r.feesUsed, feesAreEstimated: r.feesAreEstimated,
      reimbursement: r.reimbursement, profit: r.profit, units: o.items.reduce((n, i) => n + i.quantity, 0),
      returnStatus: returns.at(-1)?.status ?? null, returnCount: returns.length,
      settlementAmount: due, settlementReference: s?.reference ?? null, settlementKind: s?.kind ?? null, settlementState: sr?.state ?? null,
      settlementDate: lastPayment, receivedFromUncle: received, outstanding: received === null ? (s ? null : due) : due.minus(received),
      items: o.items.map((i, k) => {
        const variant = v(i.variantId);
        return {
          ...i, sku: variant?.sku ?? "?", variantName: variant?.name ?? "?", productName: variant?.productName ?? "", ...r.lines[k]!, id: i.id,
          productNumbers: w.numbers.filter((n) => n.orderItemId === i.id && n.status === "ACTIVE").map((n) => n.id),
          returns: (l.returnsByItem.get(i.id) ?? []).map((x) => ({ id: x.id, reference: x.reference, status: x.status, quantity: x.quantity })),
        };
      }),
    };
  }).reverse();
}

export function returnRows(l: Ledger) {
  const v = names(l.w);
  const orders = new Map(l.w.orders.map((o) => [o.id, o]));
  return l.w.returns.map((r) => {
    const o = orders.get(r.orderId);
    const item = o?.items.find((i) => i.id === r.orderItemId);
    const variant = v(item?.variantId ?? null);
    return { ...r, amazonOrderId: o?.amazonOrderId ?? "", customerName: o?.customerName ?? null, sku: variant?.sku ?? "?", variantName: variant?.name ?? "?",
      refundUsed: r.refundAmount ?? D(item?.unitPrice).times(r.quantity).toFixed(2), needsInspection: isPhysicallyBack(r) && !r.stockApproved && r.condition === "UNDER_INSPECTION" };
  }).reverse();
}

export const numberRows = (l: Ledger) => {
  const order = new Map(l.w.orders.map((o) => [o.id, o]));
  const v = names(l.w);
  return l.w.numbers.map((n) => {
    const o = n.orderId ? order.get(n.orderId) : undefined;
    return { number: n.id, status: n.status, amazonOrderId: o?.amazonOrderId ?? null, orderId: n.orderId, sku: v(o?.items.find((i) => i.id === n.orderItemId)?.variantId ?? null)?.sku ?? null, events: n.events };
  }).reverse();
};

// ───────────── Purchasing ─────────────

const onHand = (l: Ledger, f: (x: { location: Location; variantId: string; purchaseLineId: string; dispatchLineId: string | null }) => boolean) =>
  stockLayers(l.w.txns).filter(f).reduce((n, x) => n + x.quantity, 0);

export function purchaseRows(l: Ledger) {
  const v = names(l.w);
  return l.w.batches.map((b) => {
    const shared = batchSharedPerUnit(b, l.w.settings.claimInputGst);
    const lines = b.lines.map((x) => {
      const dispatched = l.w.dispatches.flatMap((d) => d.lines).filter((d) => d.purchaseLineId === x.id).reduce((n, d) => n + d.quantity, 0);
      return { ...x, sku: v(x.variantId)?.sku ?? "?", variantName: v(x.variantId)?.name ?? "?", sharedPerUnit: shared.total, unitAcquisition: l.costs.acquisition(x.id),
        lineCost: round2(l.costs.acquisition(x.id).times(x.quantity)), dispatched, atOwn: onHand(l, (s) => s.location === "OWN" && s.purchaseLineId === x.id), atAmazon: onHand(l, (s) => s.location === "AMAZON" && s.purchaseLineId === x.id) };
    });
    const productCost = sum(b.lines.map((x) => D(x.unitCost).times(x.quantity)));
    return { ...b, lines, units: shared.quantity, productCost, sharedTotal: sum([b.shippingTotal, b.dutiesTotal, b.otherTotal]), totalCost: productCost.plus(sum([b.shippingTotal, b.dutiesTotal, b.otherTotal])),
      shippingPerUnit: shared.shipping, dutyPerUnit: shared.duty, otherPerUnit: shared.other,
      dispatchedUnits: lines.reduce((n, x) => n + x.dispatched, 0), ownUnits: lines.reduce((n, x) => n + x.atOwn, 0) };
  }).reverse();
}

export function dispatchRows(l: Ledger) {
  const v = names(l.w);
  const batch = new Map(l.w.batches.map((b) => [b.id, b.reference]));
  return l.w.dispatches.map((d) => {
    const per = dispatchShippingPerUnit(d);
    const units = d.lines.reduce((n, x) => n + x.quantity, 0);
    const confirmed = d.lines.every((x) => x.receivedQuantity !== null);
    return { ...d, units, shippingPerUnit: per, confirmed, receivedUnits: confirmed ? d.lines.reduce((n, x) => n + x.receivedQuantity!, 0) : null, batches: [...new Set(d.lines.map((x) => batch.get(x.batchId)))].join(", "),
      lines: d.lines.map((x) => ({ ...x, sku: v(x.variantId)?.sku ?? "?", variantName: v(x.variantId)?.name ?? "?", batchReference: batch.get(x.batchId), unitAcquisition: l.costs.acquisition(x.purchaseLineId), unitLanded: l.costs.unit(x.purchaseLineId, x.id) })) };
  }).reverse();
}

// ───────────── Inventory ─────────────

function stockCounts(l: Ledger, match: { variantId?: string; purchaseLineId?: string }) {
  const { w } = l;
  const lines = w.batches.flatMap((b) => b.lines.map((x) => ({ ...x, received: b.receivedDate !== null }))).filter((x) => (match.variantId ? x.variantId === match.variantId : x.id === match.purchaseLineId));
  const ids = new Set(lines.map((x) => x.id));
  const layers = stockLayers(w.txns).filter((x) => ids.has(x.purchaseLineId));
  const at = (loc: Location) => layers.filter((x) => x.location === loc).reduce((n, x) => n + x.quantity, 0);
  const dl = w.dispatches.flatMap((d) => d.lines).filter((x) => ids.has(x.purchaseLineId));
  const items = w.orders.filter((o) => o.status !== "CANCELLED").flatMap((o) => o.items);
  const allocated = (i: Order["items"][number]) => i.allocations.filter((a) => ids.has(a.purchaseLineId)).reduce((n, a) => n + a.quantity, 0);
  const sold = items.reduce((n, i) => n + allocated(i), 0);
  let returned = 0, notReturned = 0, damaged = 0, inspecting = 0;
  for (const i of items) {
    // A return on a line that mixed batches is shown under the batch it was last taken from.
    if (match.purchaseLineId ? i.allocations.at(-1)?.purchaseLineId !== match.purchaseLineId : !allocated(i)) continue;
    for (const r of l.returnsByItem.get(i.id) ?? []) {
      if (r.status === "REFUNDED_NOT_RETURNED") notReturned += r.quantity;
      if (!isPhysicallyBack(r)) continue;
      returned += r.quantity;
      if (r.condition === "DAMAGED" || r.condition === "MISSING_PARTS") damaged += r.quantity;
      if (r.condition === "UNDER_INSPECTION") inspecting += r.quantity;
    }
  }
  for (const a of w.adjustments) if (ids.has(a.purchaseLineId) && a.kind === "DECREASE" && /damage|broken/i.test(a.reason)) damaged += a.quantity;
  const own = at("OWN"), amazon = at("AMAZON");
  return {
    purchased: lines.filter((x) => x.received).reduce((n, x) => n + x.quantity, 0), incoming: lines.filter((x) => !x.received).reduce((n, x) => n + x.quantity, 0),
    own, amazon, available: own + amazon, dispatched: dl.reduce((n, x) => n + x.quantity, 0),
    amazonConfirmed: dl.reduce((n, x) => n + (x.receivedQuantity ?? 0), 0), awaitingConfirmation: dl.filter((x) => x.receivedQuantity === null).reduce((n, x) => n + x.quantity, 0),
    lostInTransit: dl.reduce((n, x) => n + (x.receivedQuantity === null ? 0 : x.quantity - x.receivedQuantity), 0),
    sold, returned, damaged, inspecting, refundedNotReturned: notReturned,
    value: round2(l.costs.value(layers)),
  };
}

/** Recent sales speed and how long the stock lasts. Null when there were no recent sales. */
function pace(l: Ledger, variantId: string, stock: number) {
  const from = addDays(l.now, -29);
  const sales = l.w.orders.filter((o) => o.orderDate >= from && o.orderDate <= l.now && o.status !== "CANCELLED")
    .flatMap((o) => o.items.map((i, k) => ({ date: o.orderDate, i, kept: l.orders.get(o.id)!.lines[k]!.keptQuantity }))).filter((x) => x.i.variantId === variantId);
  const units = sales.reduce((n, x) => n + x.kept, 0);
  if (units === 0) return { soldLast30: 0, daysLeft: null };
  return { soldLast30: units, daysLeft: Math.max(0, Math.floor((stock * 30) / units)) };
}

export function inventoryView(l: Ledger) {
  const { w } = l;
  const v = names(w);
  const batch = new Map(w.batches.flatMap((b) => b.lines.map((x) => [x.id, b] as const)));
  const dispatch = new Map(w.dispatches.flatMap((d) => d.lines.map((x) => [x.id, d] as const)));
  return {
    byVariant: w.variants.map((x) => {
      const c = stockCounts(l, { variantId: x.id });
      return { id: x.id, sku: x.sku, name: x.name, productName: v(x.id)!.productName, archived: x.archivedAt !== null, reorderLevel: x.reorderLevel, low: !x.archivedAt && c.available <= x.reorderLevel, ...c, ...pace(l, x.id, c.available) };
    }).filter((x) => !x.archived || x.available !== 0),
    byBatch: w.batches.flatMap((b) => b.lines.map((x) => ({ id: x.id, batchId: b.id, reference: b.reference, purchaseDate: b.purchaseDate, sku: v(x.variantId)?.sku ?? "?", name: v(x.variantId)?.name ?? "?", ...stockCounts(l, { purchaseLineId: x.id }) }))).reverse(),
    layers: stockLayers(w.txns).filter((x) => x.quantity !== 0).map((x) => ({ ...x, key: `${x.location}|${x.purchaseLineId}|${x.dispatchLineId ?? ""}`, sku: v(x.variantId)?.sku ?? "?", name: v(x.variantId)?.name ?? "?", batchReference: batch.get(x.purchaseLineId)?.reference, dispatchReference: x.dispatchLineId ? dispatch.get(x.dispatchLineId)?.reference : null, unitCost: l.costs.unit(x.purchaseLineId, x.dispatchLineId) })),
    movements: [...w.txns].reverse().map((t) => ({ ...t, sku: v(t.variantId)?.sku ?? "?", batchReference: batch.get(t.purchaseLineId)?.reference, dispatchReference: t.dispatchLineId ? dispatch.get(t.dispatchLineId)?.reference : null })),
    adjustments: [...w.adjustments].reverse().map((a) => ({ ...a, sku: v(a.variantId)?.sku ?? "?", batchReference: batch.get(a.purchaseLineId)?.reference })),
  };
}

// ───────────── Products and price check ─────────────

/** What one unit really costs and the lowest price that does not lose money. */
export function priceCheck(l: Ledger, variantId: string) {
  const x = l.w.variants.find((a) => a.id === variantId)!;
  const layers = stockLayers(l.w.txns).filter((a) => a.variantId === variantId && a.quantity > 0);
  const amazon = layers.filter((a) => a.location === "AMAZON");
  const use = amazon.length ? amazon : layers;
  const units = use.reduce((n, a) => n + a.quantity, 0);
  let cost = units ? l.costs.value(use).div(units) : null;
  if (!cost) {
    const last = l.w.batches.flatMap((b) => b.lines).filter((a) => a.variantId === variantId).at(-1);
    cost = last ? l.costs.acquisition(last.id) : null;
  }
  if (!cost) return null;
  const { settings } = l.w;
  const price = D(x.sellingPrice), rate = settings.deductGstInProfit ? D(x.gstRate) : ZERO, pct = D(x.feePercent).div(100);
  const gst = price.times(rate).div(rate.plus(100));
  const fees = price.times(pct).plus(D(x.feeFixed));
  const profit = price.minus(gst).minus(fees).minus(cost).minus(D(x.packagingCost));
  const kept = new Decimal(100).div(rate.plus(100)).minus(pct);
  return { unitCost: cost, gst, fees, packaging: D(x.packagingCost), profit, marginPercent: price.isZero() ? ZERO : profit.div(price).times(100),
    breakEven: kept.gt(0) ? cost.plus(D(x.feeFixed)).plus(D(x.packagingCost)).div(kept).toDecimalPlaces(2, Decimal.ROUND_UP) : null, basis: amazon.length ? "stock at Amazon" : units ? "stock at your location" : "last purchase" };
}

export function productRows(l: Ledger) {
  const profit = new Map<string, PnlAmounts>();
  for (const e of l.events()) if (e.variantId) profit.set(e.variantId, addPnl(profit.get(e.variantId) ?? emptyPnl(), e.amounts));
  return l.w.products.map((p) => ({
    ...p,
    variants: l.w.variants.filter((x) => x.productId === p.id).map((x) => {
      const c = stockCounts(l, { variantId: x.id });
      const a = profit.get(x.id) ?? emptyPnl();
      return { ...x, stock: c.available, own: c.own, amazon: c.amazon, returned: c.returned, unitsSold: c.sold, totalSales: a.netSales, netProfit: a.netProfit, priceCheck: priceCheck(l, x.id), ...pace(l, x.id, c.available) };
    }),
  }));
}

// ───────────── Settlements ─────────────

export function settlementView(l: Ledger) {
  const { w } = l;
  const list = w.settlements.map((s) => {
    const r = l.settlements.get(s.id)!;
    const orders = l.ordersBySettlement.get(s.id) ?? [];
    const payments = w.payments.flatMap((p) => p.allocations.filter((a) => a.settlementId === s.id).map((a) => ({ id: p.id, reference: p.reference, date: p.date, amount: a.amount })));
    // For consolidated statements, show how far the linked orders are from the statement.
    const linked = sum(orders.map((o) => o.amazonAmountReceived));
    return { ...s, ...r, typedAmazonAmount: s.amazonAmount, typedShippingCost: s.shippingCost, typedGst: s.gst, orderIds: orders.map((o) => o.id),
      orders: orders.map((o) => ({ id: o.id, amazonOrderId: o.amazonOrderId, orderDate: o.orderDate, customerName: o.customerName, amazonAmountReceived: o.amazonAmountReceived, due: l.due(o) })),
      payments, lastPaymentDate: payments.map((p) => p.date).sort().at(-1) ?? null, ordersDifference: s.kind === "PERIOD" && orders.length ? r.amazonAmount.minus(linked) : null };
  }).reverse();
  const payments = w.payments.map((p) => ({ ...p, allocated: sum(p.allocations.map((a) => a.amount)), unallocated: D(p.amount).minus(sum(p.allocations.map((a) => a.amount))),
    settlements: p.allocations.map((a) => ({ ...a, reference: w.settlements.find((s) => s.id === a.settlementId)?.reference ?? "?" })) })).reverse();
  const unsettled = (l.ordersBySettlement.get(null) ?? []).filter((o) => o.status !== "CANCELLED" || o.amazonAmountReceived !== null)
    .map((o) => ({ id: o.id, amazonOrderId: o.amazonOrderId, orderDate: o.orderDate, customerName: o.customerName, status: l.status(o), amazonAmountReceived: o.amazonAmountReceived, due: l.due(o) })).reverse();
  return { settlements: list, payments, unsettledOrders: unsettled, position: l.moneyPosition() };
}

export function reimbursementRows(l: Ledger) {
  const v = names(l.w);
  const orders = new Map(l.w.orders.map((o) => [o.id, o.amazonOrderId]));
  const setts = new Map(l.w.settlements.map((s) => [s.id, s.reference]));
  return l.w.reimbursements.map((r) => ({ ...r, amazonOrderId: r.orderId ? orders.get(r.orderId) : null, sku: v(r.variantId)?.sku ?? null, settlementReference: r.settlementId ? setts.get(r.settlementId) : null })).reverse();
}

export function expenseRows(l: Ledger) {
  const orders = new Map(l.w.orders.map((o) => [o.id, o.amazonOrderId]));
  const batches = new Map(l.w.batches.map((b) => [b.id, b.reference]));
  return l.w.expenses.map((e) => ({ ...e, amazonOrderId: e.orderId ? orders.get(e.orderId) : null, batchReference: e.batchId ? batches.get(e.batchId) : null })).reverse();
}

// ───────────── Tax ─────────────

export interface TaxRow { id: string; date: Day; type: string; reference: string; sku: string; taxableValue: Decimal; gstCollected: Decimal; gstPaid: Decimal; taxPaidOverride: Decimal | null; net: Decimal; notes: string | null; manual: boolean }

/** Sales, purchase and expense GST is derived here, so it can never disagree with its source record. */
export function taxRows(l: Ledger): TaxRow[] {
  const { w } = l;
  const v = names(w);
  const rows: Omit<TaxRow, "net">[] = [];
  for (const o of w.orders) {
    const r = l.orders.get(o.id)!;
    if (o.status === "CANCELLED" && !r.gstOverridden) continue;
    const collected = r.gstCalculated;
    rows.push({ id: `order-${o.id}`, date: o.orderDate, type: "Sale", reference: o.amazonOrderId, sku: o.items.map((i) => v(i.variantId)?.sku).join(", "),
      taxableValue: sum(r.lines.map((x) => x.totalSales.plus(x.refundRetained))).minus(collected), gstCollected: collected, gstPaid: ZERO, taxPaidOverride: r.gstOverridden ? r.gstUsed : null, notes: null, manual: false });
  }
  for (const b of w.batches) if (!D(b.gstInDuties).isZero())
    rows.push({ id: `batch-${b.id}`, date: b.purchaseDate, type: "Import GST", reference: b.reference, sku: "", taxableValue: ZERO, gstCollected: ZERO, gstPaid: D(b.gstInDuties), taxPaidOverride: null, notes: "Already inside the import duties total", manual: false });
  for (const e of w.expenses) if (!D(e.gst).isZero())
    rows.push({ id: `expense-${e.id}`, date: e.date, type: "Expense", reference: e.description, sku: "", taxableValue: D(e.amountBeforeGst), gstCollected: ZERO, gstPaid: D(e.gst), taxPaidOverride: null, notes: null, manual: false });
  for (const t of w.taxRecords)
    rows.push({ id: t.id, date: t.date, type: t.type, reference: t.referenceId ?? "", sku: v(t.variantId)?.sku ?? "", taxableValue: D(t.taxableValue), gstCollected: D(t.gstCollected), gstPaid: D(t.gstPaid), taxPaidOverride: t.taxPaidOverride === null ? null : D(t.taxPaidOverride), notes: t.notes, manual: true });
  return rows.map((r) => ({ ...r, net: (r.taxPaidOverride ?? r.gstCollected).minus(r.gstPaid) })).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// ───────────── Profit and loss ─────────────

export type Grouping = "day" | "week" | "month";
export function bucket(d: Day, g: Grouping): Day {
  if (g === "day") return d;
  if (g === "month") return `${d.slice(0, 7)}-01`;
  return addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
}
const nextBucket = (d: Day, g: Grouping): Day => (g === "day" ? addDays(d, 1) : g === "week" ? addDays(d, 7) : bucket(addDays(d, 31), "month"));

export function periods(events: PnlEvent[], g: Grouping, from: Day | null, to: Day | null) {
  const total = (es: PnlEvent[]) => es.reduce((a, e) => addPnl(a, e.amounts), emptyPnl());
  const opening = from ? total(events.filter((e) => e.date < from)).netProfit : ZERO;
  const inRange = events.filter((e) => (!from || e.date >= from) && (!to || e.date <= to)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const rows: ({ period: Day; cumulative: Decimal } & PnlAmounts)[] = [];
  if (inRange.length) {
    const byBucket = new Map<Day, PnlEvent[]>();
    for (const e of inRange) byBucket.set(bucket(e.date, g), [...(byBucket.get(bucket(e.date, g)) ?? []), e]);
    const last = bucket(inRange.at(-1)!.date, g);
    let run = opening;
    for (let b = bucket(inRange[0]!.date, g); b <= last; b = nextBucket(b, g)) {
      const t = total(byBucket.get(b) ?? []);
      run = run.plus(t.netProfit);
      rows.push({ period: b, ...t, cumulative: run });
    }
  }
  return { opening, totals: total(inRange), closing: opening.plus(total(inRange).netProfit), rows, events: inRange };
}

export function pnlView(l: Ledger, g: Grouping, from: Day | null, to: Day | null) {
  const p = periods(l.events(), g, from, to);
  const v = names(l.w);
  const group = (key: (e: PnlEvent) => string | null) => {
    const m = new Map<string, PnlAmounts>();
    for (const e of p.events) { const k = key(e); if (k) m.set(k, addPnl(m.get(k) ?? emptyPnl(), e.amounts)); }
    return [...m.entries()].map(([name, a]) => ({ name, ...a, margin: a.netSales.isZero() ? ZERO : a.netProfit.div(a.netSales).times(100) })).sort((a, b) => b.netProfit.comparedTo(a.netProfit));
  };
  const general = p.events.filter((e) => !e.variantId).reduce((a, e) => addPnl(a, e.amounts), emptyPnl());
  const byCategory = new Map<string, Decimal>();
  for (const e of p.events) if (e.category) byCategory.set(e.category, (byCategory.get(e.category) ?? ZERO).plus(e.amounts.otherExpenses));
  return { opening: p.opening, closing: p.closing, totals: p.totals, periods: p.rows, unassigned: general,
    byVariant: group((e) => v(e.variantId)?.sku ?? null), byProduct: group((e) => v(e.variantId)?.productName ?? null),
    expensesByCategory: [...byCategory.entries()].map(([name, amount]) => ({ name, amount })) };
}

// ───────────── Dashboard ─────────────

export interface DashFilter { from: Day | null; to: Day | null; variantId: string | null; batchId: string | null; status: string | null }

export function dashboardView(l: Ledger, f: DashFilter) {
  const { w } = l;
  const v = names(w);
  const scoped = Boolean(f.variantId || f.batchId || f.status);
  const events = l.events().flatMap((e): PnlEvent[] => {
    if (f.variantId && e.variantId !== f.variantId) return [];
    if (f.status && e.status !== f.status) return [];
    if (!f.batchId) return [e];
    const share = e.batchShare.get(f.batchId);
    return share ? [{ ...e, amounts: addPnl(emptyPnl(), e.amounts, share) }] : [];
  });
  const span = events.filter((e) => (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to)).map((e) => e.date).sort();
  const days = span.length ? (Date.parse(span.at(-1)!) - Date.parse(span[0]!)) / 864e5 : 0;
  const g: Grouping = days <= 31 ? "day" : days <= 120 ? "week" : "month";
  const p = periods(events, g, f.from, f.to);
  const byVariant = new Map<string, PnlAmounts>();
  for (const e of p.events) if (e.variantId) byVariant.set(e.variantId, addPnl(byVariant.get(e.variantId) ?? emptyPnl(), e.amounts));

  const inv = w.variants.filter((x) => !f.variantId || x.id === f.variantId);
  const batchLines = f.batchId ? new Set(w.batches.find((b) => b.id === f.batchId)?.lines.map((x) => x.id)) : null;
  const layers = stockLayers(w.txns).filter((x) => (!f.variantId || x.variantId === f.variantId) && (!batchLines || batchLines.has(x.purchaseLineId)));
  const at = (loc: Location) => layers.filter((x) => x.location === loc).reduce((n, x) => n + x.quantity, 0);
  const inScope = (x: { variantId: string; id?: string; purchaseLineId?: string }) => (!f.variantId || x.variantId === f.variantId) && (!batchLines || batchLines.has(x.purchaseLineId ?? x.id!));

  const months = new Map<string, Decimal>();
  for (const e of l.events()) if (e.source === "EXPENSE" && (!f.from || e.date >= f.from) && (!f.to || e.date <= f.to)) months.set(e.date.slice(0, 7), (months.get(e.date.slice(0, 7)) ?? ZERO).plus(e.amounts.otherExpenses));
  const settle = new Map<string, { due: Decimal; paid: Decimal }>();
  const month = (d: Day) => { const k = d.slice(0, 7); if (!settle.has(k)) settle.set(k, { due: ZERO, paid: ZERO }); return settle.get(k)!; };
  for (const s of w.settlements) { const m = month(s.date); m.due = m.due.plus(l.settlements.get(s.id)!.due); }
  for (const x of w.payments) { const m = month(x.date); m.paid = m.paid.plus(D(x.amount)); }

  return {
    grouping: g, scoped, totals: p.totals, cumulative: p.closing, series: p.rows,
    stock: {
      purchased: w.batches.filter((b) => b.receivedDate).flatMap((b) => b.lines).filter(inScope).reduce((n, x) => n + x.quantity, 0),
      dispatched: w.dispatches.flatMap((d) => d.lines).filter((x) => inScope({ variantId: x.variantId, purchaseLineId: x.purchaseLineId })).reduce((n, x) => n + x.quantity, 0),
      own: at("OWN"), amazon: at("AMAZON"), value: round2(l.costs.value(layers)),
      byVariant: inv.filter((x) => !x.archivedAt).map((x) => ({ sku: x.sku, own: layers.filter((y) => y.variantId === x.id && y.location === "OWN").reduce((n, y) => n + y.quantity, 0), amazon: layers.filter((y) => y.variantId === x.id && y.location === "AMAZON").reduce((n, y) => n + y.quantity, 0) })),
    },
    byVariant: [...byVariant.entries()].map(([id, a]) => ({ sku: v(id)?.sku ?? "?", sales: a.netSales, profit: a.netProfit, units: a.units.toNumber(), returned: a.returnedUnits.toNumber(), notReturned: a.refundedNotReturnedUnits.toNumber() })).sort((a, b) => b.units - a.units),
    money: l.moneyPosition(),
    monthlyExpenses: [...months.entries()].sort().map(([m, amount]) => ({ month: m, amount })),
    settlementHistory: [...settle.entries()].sort().map(([m, x]) => ({ month: m, ...x })),
    attention: attention(l),
    empty: w.batches.length === 0 && w.orders.length === 0,
  };
}

export interface AttentionItem { kind: string; tone: "warning" | "critical" | "info"; title: string; detail: string; link: string }

export function attention(l: Ledger): AttentionItem[] {
  const { w } = l;
  const out: AttentionItem[] = [];
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const pos = l.moneyPosition();
  if (pos.owed.gt(0)) {
    const oldest = w.settlements.filter((s) => l.settlements.get(s.id)!.remaining.gt(0)).map((s) => s.date).sort()[0];
    out.push({ kind: "owed", tone: "warning", title: `${w.settings.uncleName} owes you ₹${Number(pos.owed.toFixed(2)).toLocaleString("en-IN")}`, detail: oldest ? `${plural(pos.openSettlements, "open settlement")}, oldest from ${new Date(`${oldest}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : `${plural(pos.unsettledOrders, "paid order")} not in a settlement yet`, link: "/settlements" });
  }
  const inspect = returnRows(l).filter((r) => r.needsInspection);
  if (inspect.length) out.push({ kind: "inspect", tone: "warning", title: `${plural(inspect.length, "returned product")} waiting for inspection`, detail: `${inspect.map((r) => r.sku).slice(0, 3).join(", ")}. Inspect them to put good units back in stock.`, link: "/returns" });
  const approved = returnRows(l).filter((r) => isPhysicallyBack(r) && !r.stockApproved && (r.condition === "SELLABLE" || r.condition === "OPENED_USED"));
  if (approved.length) out.push({ kind: "approve", tone: "warning", title: `${plural(approved.length, "inspected return")} not back in stock`, detail: "Approve the stock change on each return, or leave it if you won't resell the unit.", link: "/returns" });
  const unpaid = w.orders.filter((o) => l.status(o) === "DELIVERED_CLOSED" && o.amazonAmountReceived === null && o.settlementId === null);
  if (unpaid.length) out.push({ kind: "unpaid", tone: "critical", title: `${plural(unpaid.length, "delivered order")} without an Amazon payment`, detail: "The return period is over. Enter what Amazon paid, or check with Amazon.", link: "/orders?view=unpaid" });
  const low = inventoryView(l).byVariant.filter((x) => x.low || (x.daysLeft !== null && x.daysLeft <= 14));
  for (const x of low.slice(0, 4)) out.push({ kind: "stock", tone: x.available <= 0 ? "critical" : "warning", title: x.available <= 0 ? `${x.sku} is out of stock` : `${x.sku} is running low: ${x.available} left`, detail: x.daysLeft !== null ? `About ${plural(x.daysLeft, "day")} left at the last 30 days' sales speed` : `Reorder level is ${x.reorderLevel}`, link: "/inventory" });
  const noStock = inventoryView(l).byVariant.filter((x) => x.amazon <= 0 && x.own > 0);
  if (noStock.length) out.push({ kind: "send", tone: "info", title: `${noStock.map((x) => x.sku).join(", ")}: nothing at Amazon`, detail: `You still have ${plural(noStock.reduce((n, x) => n + x.own, 0), "unit")} at your location to send.`, link: "/dispatches" });
  const unconfirmed = w.dispatches.filter((d) => d.lines.some((x) => x.receivedQuantity === null) && addDays(d.dispatchDate, 10) < l.now);
  if (unconfirmed.length) out.push({ kind: "confirm", tone: "info", title: `${plural(unconfirmed.length, "dispatch", "dispatches")} not confirmed by Amazon`, detail: `${unconfirmed.map((d) => d.reference).join(", ")} went out more than 10 days ago.`, link: "/dispatches" });
  const unclaimed = w.orders.filter((o) => (l.returnsByOrder.get(o.id) ?? []).some((r) => r.status === "REFUNDED_NOT_RETURNED") && !w.reimbursements.some((r) => r.orderId === o.id && r.kind === "REFUNDED_NOT_RETURNED"));
  if (unclaimed.length) out.push({ kind: "unclaimed", tone: "warning", title: `${plural(unclaimed.length, "refunded order")} never returned or claimed`, detail: `Claim a reimbursement for ${unclaimed.slice(0, 3).map((o) => o.amazonOrderId).join(", ")}.`, link: `/reimbursements?claim=${unclaimed[0]!.id}` });
  const claims = w.reimbursements.filter((r) => ["CLAIMED", "PENDING", "APPROVED"].includes(r.status));
  if (claims.length) out.push({ kind: "claims", tone: "info", title: `${plural(claims.length, "reimbursement claim")} still open`, detail: `₹${Number(sum(claims.map((r) => r.approvedAmount ?? r.claimAmount)).toFixed(2)).toLocaleString("en-IN")} claimed or approved`, link: "/reimbursements" });
  return out;
}

export function searchAll(l: Ledger, q: string) {
  const { w } = l;
  const s = q.toLowerCase().trim();
  const hit = (...xs: (string | number | null | undefined)[]) => xs.some((x) => x !== null && x !== undefined && String(x).toLowerCase().includes(s));
  const v = names(w);
  return [
    ...w.orders.filter((o) => hit(o.amazonOrderId, o.customerName, o.pincode)).map((o) => ({ type: "Order", title: o.amazonOrderId, detail: [o.customerName, o.orderDate].filter(Boolean).join(", "), link: `/orders/${o.id}` })),
    ...w.numbers.filter((n) => /^\d+$/.test(s) && n.id === Number(s) && n.orderId).map((n) => ({ type: "Product number", title: `No. ${n.id}`, detail: w.orders.find((o) => o.id === n.orderId)?.amazonOrderId ?? "", link: `/orders/${n.orderId}` })),
    ...w.variants.filter((x) => hit(x.sku, x.name, v(x.id)?.productName)).map((x) => ({ type: "Product", title: x.sku, detail: x.name, link: "/products" })),
    ...w.returns.filter((r) => hit(r.reference)).map((r) => ({ type: "Return", title: r.reference, detail: r.returnDate, link: `/orders/${r.orderId}` })),
    ...w.batches.filter((b) => hit(b.reference, b.supplierName, b.supplierReference)).map((b) => ({ type: "Purchase", title: b.reference, detail: b.supplierName, link: "/purchases" })),
    ...w.dispatches.filter((d) => hit(d.reference, d.trackingRef)).map((d) => ({ type: "Dispatch", title: d.reference, detail: d.dispatchDate, link: "/dispatches" })),
    ...w.settlements.filter((x) => hit(x.reference)).map((x) => ({ type: "Settlement", title: x.reference, detail: x.date, link: "/settlements" })),
  ].slice(0, 20);
}
