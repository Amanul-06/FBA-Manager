import { CostBook } from "./costing.js";
import { D, Decimal, round2, sum, ZERO } from "./money.js";
import { calculateOrder, reimbursementReceived, splitReimbursement, type OrderResult } from "./order-calc.js";
import { calculateSettlement, orderDue, type SettlementResult } from "./settlement-calc.js";
import { displayStatus, isPhysicallyBack, today } from "./status.js";
import type { Day, DisplayOrderStatus, InventoryTxn, Order, Reimbursement, Return, World } from "./types.js";

export const groupBy = <T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> => {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x);
    const a = m.get(k);
    if (a) a.push(x);
    else m.set(k, [x]);
  }
  return m;
};

/** One dated movement in profit and loss. Every report is a sum of these. */
export interface PnlEvent {
  date: Day;
  source: "ORDER" | "REIMBURSEMENT" | "EXPENSE" | "STOCK";
  variantId: string | null;
  status: DisplayOrderStatus | null;
  /** Share of the event that belongs to each purchase batch */
  batchShare: Map<string, Decimal>;
  category?: string;
  amounts: PnlAmounts;
}

export const PNL_KEYS = [
  "grossBusiness", "netSales", "gst", "amazonFees", "estimatedFees", "productCost", "packagingCost", "miscCost",
  "amazonShipping", "returnLosses", "reimbursements", "otherExpenses", "stockLosses", "netProfit",
  "units", "keptUnits", "returnedUnits", "refundedNotReturnedUnits",
] as const;
export type PnlKey = (typeof PNL_KEYS)[number];
export type PnlAmounts = Record<PnlKey, Decimal>;
export const emptyPnl = (): PnlAmounts => Object.fromEntries(PNL_KEYS.map((k) => [k, ZERO])) as PnlAmounts;
export const addPnl = (a: PnlAmounts, b: PnlAmounts, share: Decimal | null = null): PnlAmounts =>
  Object.fromEntries(PNL_KEYS.map((k) => [k, a[k].plus(share ? b[k].times(share) : b[k])])) as PnlAmounts;

/** Runs every calculation once over the loaded records. */
export class Ledger {
  readonly costs: CostBook;
  readonly orders = new Map<string, OrderResult>();
  readonly settlements = new Map<string, SettlementResult>();
  readonly returnsByItem: Map<string, Return[]>;
  readonly returnsByOrder: Map<string, Return[]>;
  readonly restockByReturn: Map<string, InventoryTxn[]>;
  readonly ordersBySettlement: Map<string | null, Order[]>;
  private readonly reimbursementsByOrder: Map<string, Reimbursement[]>;

  constructor(readonly w: World, readonly now: Day = today()) {
    this.costs = new CostBook(w.batches, w.dispatches, w.settings.claimInputGst);
    this.returnsByItem = groupBy(w.returns, (r) => r.orderItemId);
    this.returnsByOrder = groupBy(w.returns, (r) => r.orderId);
    this.restockByReturn = groupBy(w.txns.filter((t) => t.refType === "RETURN"), (t) => t.refId);
    this.reimbursementsByOrder = groupBy(w.reimbursements.filter((r) => r.orderId), (r) => r.orderId!);
    this.ordersBySettlement = groupBy(w.orders, (o) => o.settlementId);
    for (const o of w.orders)
      this.orders.set(o.id, calculateOrder(o, {
        returnsByItem: this.returnsByItem, restockByReturn: this.restockByReturn,
        reimbursementsByOrder: this.reimbursementsByOrder, costs: this.costs, settings: w.settings,
      }));
    for (const s of w.settlements)
      this.settlements.set(s.id, calculateSettlement(s, (this.ordersBySettlement.get(s.id) ?? []).map((order) => {
        const r = this.orders.get(order.id)!;
        return { order, gstCalculated: r.gstCalculated, gstUsed: r.gstUsed };
      }), w.payments));
  }

  due(o: Order): Decimal {
    return orderDue(o, this.orders.get(o.id)!.gstCalculated);
  }
  status(o: Order): DisplayOrderStatus {
    return displayStatus(o, this.w.settings.returnWindowDays, this.now);
  }

  /**
   * Money position with the uncle. Each Amazon rupee is counted once: through its
   * settlement when the order is in one, otherwise straight from the order.
   */
  moneyPosition() {
    const loose = (this.ordersBySettlement.get(null) ?? []).filter((o) => o.amazonAmountReceived !== null);
    const all = [...this.settlements.values()];
    const amazonReceived = sum([...all.map((s) => s.amazonAmount), ...loose.map((o) => o.amazonAmountReceived)]);
    const due = sum([...all.map((s) => s.due), ...loose.map((o) => this.due(o))]);
    const paid = sum(this.w.payments.map((p) => p.amount));
    const allocated = sum(this.w.payments.flatMap((p) => p.allocations.map((a) => a.amount)));
    const open = all.filter((s) => s.remaining.isPositive() && !s.remaining.isZero());
    return {
      amazonReceived, due, paid,
      /** Paid by uncle but not yet matched to a settlement */
      unallocated: paid.minus(allocated),
      owed: due.minus(paid),
      openSettlements: open.length,
      openSettlementAmount: sum(open.map((s) => s.remaining)),
      unsettledOrders: loose.length,
      unsettledOrderAmount: sum(loose.map((o) => this.due(o))),
    };
  }

  events(): PnlEvent[] {
    const { w } = this;
    const lineBatch = new Map(w.batches.flatMap((b) => b.lines.map((l) => [l.id, b.id] as const)));
    const out: PnlEvent[] = [];
    const orderById = new Map(w.orders.map((o) => [o.id, o]));

    const batchShare = (o: Order, i: number) => {
      const item = o.items[i]!;
      const m = new Map<string, Decimal>();
      for (const a of item.allocations) {
        const b = lineBatch.get(a.purchaseLineId);
        if (b) m.set(b, (m.get(b) ?? ZERO).plus(D(a.quantity).div(item.quantity)));
      }
      return m;
    };

    for (const o of w.orders) {
      const res = this.orders.get(o.id)!;
      const status = this.status(o);
      res.lines.forEach((l, i) => {
        const returns = this.returnsByItem.get(l.itemId) ?? [];
        out.push({
          date: o.orderDate, source: "ORDER", variantId: l.variantId, status, batchShare: batchShare(o, i),
          amounts: {
            ...emptyPnl(),
            grossBusiness: l.totalBusiness, netSales: l.totalSales,
            gst: w.settings.deductGstInProfit ? l.gst : ZERO,
            amazonFees: l.feesUsed, estimatedFees: l.feesAreEstimated ? l.feesUsed : ZERO,
            productCost: l.productCost, packagingCost: l.packagingCost, miscCost: l.miscCost,
            amazonShipping: w.settings.deductAmazonShippingInProfit ? l.amazonShipping : ZERO,
            returnLosses: l.returnLosses, netProfit: l.profitBeforeReimbursement,
            units: D(o.status === "CANCELLED" ? 0 : l.quantity), keptUnits: D(l.keptQuantity),
            returnedUnits: D(returns.filter(isPhysicallyBack).reduce((n, r) => n + r.quantity, 0)),
            refundedNotReturnedUnits: D(returns.filter((r) => r.status === "REFUNDED_NOT_RETURNED").reduce((n, r) => n + r.quantity, 0)),
          },
        });
      });
    }

    for (const r of w.reimbursements) {
      const amount = reimbursementReceived(r);
      if (amount.isZero()) continue;
      const date = r.receivedDate ?? r.claimDate;
      const order = r.orderId ? orderById.get(r.orderId) : undefined;
      const push = (value: Decimal, variantId: string | null, share: Map<string, Decimal>) =>
        out.push({ date, source: "REIMBURSEMENT", variantId, status: order ? this.status(order) : null, batchShare: share,
          amounts: { ...emptyPnl(), reimbursements: value, netProfit: value } });
      if (order) splitReimbursement(order, r, this.returnsByItem).forEach((v, i) => !v.isZero() && push(v, order.items[i]!.variantId, batchShare(order, i)));
      else push(amount, r.variantId, new Map());
    }

    for (const e of w.expenses) {
      if (e.alreadyCounted) continue;
      const cost = w.settings.claimInputGst ? D(e.amountBeforeGst) : D(e.totalPaid);
      out.push({ date: e.date, source: "EXPENSE", variantId: null, status: null, category: e.category,
        batchShare: e.batchId ? new Map([[e.batchId, D(1)]]) : new Map(),
        amounts: { ...emptyPnl(), otherExpenses: cost, netProfit: cost.negated() } });
    }

    // Stock that vanished or was written off, at cost. A recall nets out to the lost dispatch shipping.
    const losses = groupBy(w.txns.filter((t) => t.type === "ADJUSTMENT" || t.type === "DISPATCH_SHORTAGE"), (t) => `${t.refId}|${t.variantId}|${t.purchaseLineId}|${t.date}`);
    for (const ts of losses.values()) {
      const t = ts[0]!;
      const loss = round2(this.costs.value(ts)).negated();
      if (loss.isZero()) continue;
      const b = lineBatch.get(t.purchaseLineId);
      out.push({ date: t.date, source: "STOCK", variantId: t.variantId, status: null, batchShare: b ? new Map([[b, D(1)]]) : new Map(),
        amounts: { ...emptyPnl(), stockLosses: loss, netProfit: loss.negated() } });
    }
    return out;
  }
}
