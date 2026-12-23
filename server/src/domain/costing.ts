import { D, Decimal, sum, ZERO, type Num } from "./money.js";
import type { Dispatch, PurchaseBatch } from "./types.js";

/** Shared batch charges (shipping + duties + other) divided by every unit in the batch. */
export function batchSharedPerUnit(
  b: Pick<PurchaseBatch, "shippingTotal" | "dutiesTotal" | "gstInDuties" | "otherTotal"> & { lines: { quantity: number }[] },
  claimInputGst = false,
) {
  const qty = b.lines.reduce((n, l) => n + l.quantity, 0);
  const per = (v: Num) => (qty > 0 ? D(v).div(qty) : ZERO);
  const duties = claimInputGst ? D(b.dutiesTotal).minus(D(b.gstInDuties)) : D(b.dutiesTotal);
  const shipping = per(b.shippingTotal);
  const duty = per(duties);
  const other = per(b.otherTotal);
  return { quantity: qty, shipping, duty, other, total: shipping.plus(duty).plus(other) };
}

/** Dispatch shipping divided by the units actually sent in that dispatch. */
export function dispatchShippingPerUnit(d: { shippingTotal: Num; lines: { quantity: number }[] }): Decimal {
  const qty = d.lines.reduce((n, l) => n + l.quantity, 0);
  return qty > 0 ? D(d.shippingTotal).div(qty) : ZERO;
}

/**
 * Looks up the cost of one unit in a stock layer.
 *  - at my location: acquisition cost only
 *  - at Amazon: acquisition cost + that dispatch's own shipping share
 */
export class CostBook {
  private acq = new Map<string, Decimal>();
  private ship = new Map<string, Decimal>();

  constructor(batches: PurchaseBatch[], dispatches: Dispatch[], claimInputGst = false) {
    for (const b of batches) {
      const shared = batchSharedPerUnit(b, claimInputGst).total;
      for (const l of b.lines) this.acq.set(l.id, D(l.unitCost).plus(shared));
    }
    for (const d of dispatches) {
      const per = dispatchShippingPerUnit(d);
      for (const l of d.lines) this.ship.set(l.id, per);
    }
  }

  acquisition(purchaseLineId: string): Decimal {
    return this.acq.get(purchaseLineId) ?? ZERO;
  }
  dispatchShipping(dispatchLineId: string | null): Decimal {
    return dispatchLineId ? (this.ship.get(dispatchLineId) ?? ZERO) : ZERO;
  }
  unit(purchaseLineId: string, dispatchLineId: string | null): Decimal {
    return this.acquisition(purchaseLineId).plus(this.dispatchShipping(dispatchLineId));
  }
  value(layers: { purchaseLineId: string; dispatchLineId: string | null; quantity: number }[]): Decimal {
    return sum(layers.map((l) => this.unit(l.purchaseLineId, l.dispatchLineId).times(l.quantity)));
  }
}
