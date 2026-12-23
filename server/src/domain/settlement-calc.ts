import { D, Decimal, sum, ZERO, type Num } from "./money.js";
import type { Order, Settlement, UnclePayment } from "./types.js";

/**
 * Settlement = Amazon amount received − Amazon shipping − GST.
 *  - A tax override replaces GST, and zero is a valid override.
 *  - Shipping is skipped when it was already taken out of the Amazon amount.
 *  - Nothing is due until Amazon has paid.
 */
export function settlementDue(i: {
  amazonAmount: Num; shippingCost: Num; shippingAlreadyDeducted: boolean; gst: Num; taxPaidOverride: Num;
}): Decimal {
  if (i.amazonAmount === null || i.amazonAmount === undefined) return ZERO;
  const tax = i.taxPaidOverride === null || i.taxPaidOverride === undefined ? D(i.gst) : D(i.taxPaidOverride);
  return D(i.amazonAmount).minus(i.shippingAlreadyDeducted ? ZERO : D(i.shippingCost)).minus(tax);
}

export const orderDue = (o: Order, gstCalculated: Decimal) =>
  settlementDue({
    amazonAmount: o.amazonAmountReceived, shippingCost: o.amazonShippingCost,
    shippingAlreadyDeducted: o.shippingAlreadyDeducted, gst: gstCalculated, taxPaidOverride: o.taxPaidOverride,
  });

export interface SettlementResult {
  amazonAmount: Decimal; shippingCost: Decimal; gst: Decimal; gstOverridden: boolean;
  due: Decimal; paid: Decimal; remaining: Decimal;
  state: "AWAITING_AMAZON" | "UNPAID" | "PARTIAL" | "PAID" | "OVERPAID";
}

export function calculateSettlement(
  s: Settlement,
  linked: { order: Order; gstCalculated: Decimal; gstUsed: Decimal }[],
  payments: UnclePayment[],
): SettlementResult {
  const paid = sum(payments.flatMap((p) => p.allocations.filter((a) => a.settlementId === s.id).map((a) => a.amount)));
  let amazonAmount: Decimal, shippingCost: Decimal, gst: Decimal, due: Decimal, gstOverridden: boolean, amazonPaid: boolean;
  if (s.kind === "ORDERS") {
    const done = linked.filter((l) => l.order.amazonAmountReceived !== null);
    amazonPaid = done.length > 0;
    amazonAmount = sum(done.map((l) => l.order.amazonAmountReceived));
    shippingCost = sum(done.map((l) => l.order.amazonShippingCost));
    gst = sum(done.map((l) => l.gstUsed));
    gstOverridden = done.some((l) => l.order.taxPaidOverride !== null);
    due = sum(done.map((l) => orderDue(l.order, l.gstCalculated)));
  } else {
    amazonPaid = s.amazonAmount !== null;
    amazonAmount = D(s.amazonAmount);
    shippingCost = D(s.shippingCost);
    gstOverridden = s.taxPaidOverride !== null;
    gst = gstOverridden ? D(s.taxPaidOverride) : D(s.gst);
    due = settlementDue(s);
  }
  const remaining = due.minus(paid);
  const state = !amazonPaid && paid.isZero() ? "AWAITING_AMAZON"
    : remaining.isNegative() ? "OVERPAID"
    : remaining.isZero() ? "PAID"
    : paid.isZero() ? "UNPAID" : "PARTIAL";
  return { amazonAmount, shippingCost, gst, gstOverridden, due, paid, remaining, state };
}
