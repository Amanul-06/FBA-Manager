import type { Day, DisplayOrderStatus, Order, Return, ReturnStatus } from "./types.js";

/** These statuses take the units out of Total Sales. */
const REVERSING: ReturnStatus[] = ["RETURN_RECEIVED", "REFUND_PENDING", "REFUNDED", "REFUNDED_NOT_RETURNED"];
export const isReversing = (s: ReturnStatus) => REVERSING.includes(s);

/** True once the physical unit is back, which is what frees its product number. */
export const isPhysicallyBack = (r: Pick<Return, "status" | "receivedDate">) =>
  r.receivedDate !== null && r.status !== "RETURN_REJECTED" && r.status !== "REFUNDED_NOT_RETURNED";

export function addDays(day: Day, n: number): Day {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Today's date in India. */
export const today = (): Day => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export const returnWindowEnd = (o: Pick<Order, "deliveryDate" | "returnWindowEndOverride">, windowDays: number): Day | null =>
  o.returnWindowEndOverride ?? (o.deliveryDate ? addDays(o.deliveryDate, windowDays) : null);

export function displayStatus(o: Pick<Order, "status" | "deliveryDate" | "returnWindowEndOverride">, windowDays: number, now: Day): DisplayOrderStatus {
  if (o.status !== "DELIVERED") return o.status;
  const end = returnWindowEnd(o, windowDays);
  return end !== null && now > end ? "DELIVERED_CLOSED" : "DELIVERED_OPEN";
}
