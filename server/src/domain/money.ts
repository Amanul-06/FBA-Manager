import { Decimal } from "decimal.js";

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type Num = Decimal | string | number | null | undefined;

/** Turns any stored value into an exact decimal. Null and undefined become 0. */
export const D = (v: Num): Decimal =>
  v instanceof Decimal ? v : new Decimal(v === null || v === undefined || v === "" ? 0 : v.toString());

export const ZERO = new Decimal(0);
export const round2 = (v: Num) => D(v).toDecimalPlaces(2);
export const sum = (vs: Num[]): Decimal => vs.reduce<Decimal>((a, b) => a.plus(D(b)), ZERO);

/**
 * Splits a rupee amount over weights so the parts always add up to exactly the
 * total. Leftover paise go to the largest fractional parts.
 */
export function splitAmount(total: Num, weights: Num[]): Decimal[] {
  if (weights.length === 0) return [];
  const t = round2(total);
  let w = weights.map(D);
  let ws = sum(w);
  if (ws.isZero()) {
    w = weights.map(() => new Decimal(1));
    ws = new Decimal(weights.length);
  }
  const exact = w.map((x) => t.times(x).div(ws));
  const parts = exact.map((x) => x.toDecimalPlaces(2, Decimal.ROUND_DOWN));
  let paise = t.minus(sum(parts)).times(100).toNumber();
  const step = new Decimal(paise < 0 ? -0.01 : 0.01);
  const order = exact
    .map((x, i) => ({ i, rest: x.minus(parts[i]!).abs() }))
    .sort((a, b) => b.rest.comparedTo(a.rest) || a.i - b.i);
  for (let k = 0; paise !== 0; k++) {
    const i = order[k % order.length]!.i;
    parts[i] = parts[i]!.plus(step);
    paise += paise < 0 ? 1 : -1;
  }
  return parts;
}
