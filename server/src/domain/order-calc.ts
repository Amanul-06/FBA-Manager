import type { CostBook } from "./costing.js";
import { D, Decimal, round2, splitAmount, sum, ZERO } from "./money.js";
import { isReversing } from "./status.js";
import type { Allocation, AppSettings, InventoryTxn, Order, OrderItem, Reimbursement, Return } from "./types.js";

export interface LineResult {
  itemId: string;
  variantId: string;
  quantity: number;
  keptQuantity: number;
  /** Original value of everything ordered. Zero only for cancelled orders. */
  totalBusiness: Decimal;
  /** Value of the units the customer kept and paid for. */
  totalSales: Decimal;
  gst: Decimal;
  estimatedFees: Decimal;
  actualFees: Decimal | null;
  feesUsed: Decimal;
  feesAreEstimated: boolean;
  /** Cost of the units the customer kept. */
  productCost: Decimal;
  packagingCost: Decimal;
  miscCost: Decimal;
  amazonShipping: Decimal;
  /** Cost of returned units that did not go back into stock. */
  returnStockLoss: Decimal;
  returnFees: Decimal;
  /** Money kept because the refund was smaller than the value of the units (negative if larger). */
  refundRetained: Decimal;
  returnLosses: Decimal;
  reimbursement: Decimal;
  /** Profit before reimbursements. */
  profitBeforeReimbursement: Decimal;
  profit: Decimal;
}

export interface OrderResult {
  lines: LineResult[];
  /** GST worked out from GST-inclusive prices. */
  gstCalculated: Decimal;
  /** The override when there is one, otherwise the calculated figure. */
  gstUsed: Decimal;
  gstOverridden: boolean;
  totalBusiness: Decimal;
  totalSales: Decimal;
  feesUsed: Decimal;
  feesAreEstimated: boolean;
  reimbursement: Decimal;
  profit: Decimal;
}

/** GST contained in a GST-inclusive amount. */
export const gstInside = (gross: Decimal, rate: Decimal) => round2(gross.times(rate).div(rate.plus(100)));

export const estimateFee = (i: Pick<OrderItem, "quantity" | "unitPrice" | "feePercent" | "feeFixed">) =>
  round2(D(i.unitPrice).times(D(i.feePercent)).div(100).plus(D(i.feeFixed)).times(i.quantity));

/** Actual fee wins whenever one has been entered, including zero. */
export function feesFor(i: Pick<OrderItem, "quantity" | "unitPrice" | "feePercent" | "feeFixed" | "actualFee">) {
  const estimated = estimateFee(i);
  const actual = i.actualFee === null ? null : D(i.actualFee);
  return { estimated, actual, used: actual ?? estimated, isEstimated: actual === null };
}

/** Only money actually received counts. */
export const reimbursementReceived = (r: Reimbursement) => (r.status === "RECEIVED" ? D(r.amountReceived) : ZERO);

/**
 * Share of one reimbursement per order line. A refunded-not-returned claim covers the
 * whole order, so it goes to the lines whose units never came back. Other claims go to
 * the matching SKU, or are spread by line value.
 */
export function splitReimbursement(order: Order, r: Reimbursement, returnsByItem: Map<string, Return[]>): Decimal[] {
  const amount = reimbursementReceived(r);
  if (r.kind === "REFUNDED_NOT_RETURNED") {
    const lost = order.items.map((i) => D(i.unitPrice).times((returnsByItem.get(i.id) ?? []).filter((x) => x.status === "REFUNDED_NOT_RETURNED").reduce((n, x) => n + x.quantity, 0)));
    if (!sum(lost).isZero()) return splitAmount(amount, lost);
  }
  const matching = order.items.map((i) => (r.variantId && i.variantId === r.variantId ? 1 : 0));
  const weights = matching.some(Boolean) ? matching : order.items.map((i) => D(i.unitPrice).times(i.quantity));
  return splitAmount(amount, weights);
}

export interface OrderInputs {
  returnsByItem: Map<string, Return[]>;
  /** Net restock ledger entries by return id */
  restockByReturn: Map<string, InventoryTxn[]>;
  reimbursementsByOrder: Map<string, Reimbursement[]>;
  costs: CostBook;
  settings: Pick<AppSettings, "deductGstInProfit" | "deductAmazonShippingInProfit">;
}

export function calculateOrder(order: Order, inp: OrderInputs): OrderResult {
  const cancelled = order.status === "CANCELLED";

  const base = order.items.map((item) => {
    const price = D(item.unitPrice);
    const returns = (inp.returnsByItem.get(item.id) ?? []).filter((r) => isReversing(r.status));
    const reversed = returns.reduce((n, r) => n + r.quantity, 0);
    const kept = cancelled ? 0 : item.quantity - reversed;
    const totalBusiness = cancelled ? ZERO : price.times(item.quantity);
    const totalSales = price.times(kept);

    const refundRetained = cancelled
      ? ZERO
      : sum(returns.map((r) => (r.refundAmount === null ? ZERO : price.times(r.quantity).minus(D(r.refundAmount)))));

    // A cancelled order costs nothing unless Amazon actually charged a fee.
    const fee = feesFor(item);
    const feesUsed = cancelled ? (fee.actual ?? ZERO) : fee.used;

    const soldCost = inp.costs.value(item.allocations as Allocation[]);
    const keptCost = item.quantity > 0 ? soldCost.times(kept).div(item.quantity) : ZERO;
    const recovered = sum(
      returns.flatMap((r) => (inp.restockByReturn.get(r.id) ?? []).map((t) => inp.costs.unit(t.purchaseLineId, t.dispatchLineId).times(t.quantity))),
    );
    return {
      item, kept, totalBusiness, totalSales, refundRetained, fee, feesUsed,
      productCost: cancelled ? ZERO : round2(keptCost),
      returnStockLoss: cancelled ? ZERO : round2(soldCost.minus(keptCost).minus(recovered)),
      returnFees: cancelled ? ZERO : sum(returns.map((r) => r.returnFees)),
      gst: gstInside(totalSales.plus(refundRetained), D(item.gstRate)),
    };
  });

  const gstCalculated = sum(base.map((b) => b.gst));
  const gstOverridden = order.taxPaidOverride !== null;
  const gstUsed = gstOverridden ? D(order.taxPaidOverride) : gstCalculated;
  const lineValues = order.items.map((i) => D(i.unitPrice).times(i.quantity));
  const gstWeights = gstCalculated.isZero() ? lineValues : base.map((b) => b.gst);
  const gstParts = gstOverridden ? splitAmount(gstUsed, gstWeights) : base.map((b) => b.gst);
  const shipParts = splitAmount(order.amazonShippingCost, lineValues);
  const reimb = order.items.map(() => ZERO);
  for (const r of inp.reimbursementsByOrder.get(order.id) ?? [])
    splitReimbursement(order, r, inp.returnsByItem).forEach((v, i) => (reimb[i] = reimb[i]!.plus(v)));

  const lines = base.map((b, i): LineResult => {
    const gst = gstParts[i]!;
    const amazonShipping = shipParts[i]!;
    const packagingCost = cancelled ? ZERO : D(b.item.packagingCost);
    const miscCost = cancelled ? ZERO : D(b.item.miscCost);
    const returnLosses = b.returnStockLoss.plus(b.returnFees).minus(b.refundRetained);
    const before = b.totalSales
      .minus(inp.settings.deductGstInProfit ? gst : ZERO)
      .minus(b.feesUsed)
      .minus(b.productCost)
      .minus(packagingCost)
      .minus(miscCost)
      .minus(inp.settings.deductAmazonShippingInProfit ? amazonShipping : ZERO)
      .minus(returnLosses);
    return {
      itemId: b.item.id, variantId: b.item.variantId, quantity: b.item.quantity, keptQuantity: b.kept,
      totalBusiness: b.totalBusiness, totalSales: b.totalSales, gst,
      estimatedFees: b.fee.estimated, actualFees: b.fee.actual, feesUsed: b.feesUsed,
      feesAreEstimated: !cancelled && b.fee.isEstimated,
      productCost: b.productCost, packagingCost, miscCost, amazonShipping,
      returnStockLoss: b.returnStockLoss, returnFees: b.returnFees, refundRetained: b.refundRetained, returnLosses,
      reimbursement: reimb[i]!, profitBeforeReimbursement: before, profit: before.plus(reimb[i]!),
    };
  });

  return {
    lines, gstCalculated, gstUsed, gstOverridden,
    totalBusiness: sum(lines.map((l) => l.totalBusiness)),
    totalSales: sum(lines.map((l) => l.totalSales)),
    feesUsed: sum(lines.map((l) => l.feesUsed)),
    feesAreEstimated: lines.some((l) => l.feesAreEstimated),
    reimbursement: sum(lines.map((l) => l.reimbursement)),
    profit: sum(lines.map((l) => l.profit)),
  };
}
