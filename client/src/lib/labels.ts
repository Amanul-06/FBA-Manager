import type { Settings } from "./types";

export type Tone = "good" | "bad" | "warn" | "note" | "plain";
export const LABELS: Record<string, [string, Tone]> = {
  ORDERED: ["Ordered", "plain"], IN_TRANSIT: ["In Transit", "note"], DELIVERED: ["Delivered", "good"], DELIVERED_OPEN: ["Delivered – Return Period Open", "note"], DELIVERED_CLOSED: ["Delivered – Return Period Closed", "good"], CANCELLED: ["Cancelled", "plain"],
  RETURN_REQUESTED: ["Return Requested", "warn"], RETURN_APPROVED: ["Return Approved", "warn"], RETURN_IN_TRANSIT: ["Return on Its Way", "warn"], RETURN_RECEIVED: ["Return Received", "note"], REFUND_PENDING: ["Refund Pending", "warn"], REFUNDED: ["Refunded", "bad"], REFUNDED_NOT_RETURNED: ["Refunded – Product Not Returned", "bad"], RETURN_REJECTED: ["Return Rejected", "plain"],
  UNDER_INSPECTION: ["Under Inspection", "warn"], SELLABLE: ["Sellable", "good"], OPENED_USED: ["Opened / Used", "warn"], DAMAGED: ["Damaged", "bad"], MISSING_PARTS: ["Missing Parts", "bad"],
  CLAIMED: ["Claimed", "note"], PENDING: ["Pending", "warn"], APPROVED: ["Approved", "note"], RECEIVED: ["Received", "good"], REJECTED: ["Rejected", "bad"],
  AWAITING_AMAZON: ["Waiting for Amazon", "plain"], UNPAID: ["Unpaid", "bad"], PARTIAL: ["Partly paid", "warn"], PAID: ["Paid", "good"], OVERPAID: ["Overpaid", "note"],
  REFUNDED_NOT_RETURNED_CLAIM: ["Refunded, not returned", "plain"], LOST_OR_DAMAGED: ["Lost or damaged stock", "plain"], OTHER: ["Other", "plain"],
  OWN: ["My location", "plain"], AMAZON: ["Amazon", "plain"],
};
export const ORDER_STATUSES = ["ORDERED", "IN_TRANSIT", "DELIVERED", "CANCELLED"];
export const ORDER_VIEW_STATUSES = ["ORDERED", "IN_TRANSIT", "DELIVERED_OPEN", "DELIVERED_CLOSED", "CANCELLED"];
export const RETURN_STATUSES = ["RETURN_REQUESTED", "RETURN_APPROVED", "RETURN_IN_TRANSIT", "RETURN_RECEIVED", "REFUND_PENDING", "REFUNDED", "REFUNDED_NOT_RETURNED", "RETURN_REJECTED"];
export const CONDITIONS = ["UNDER_INSPECTION", "SELLABLE", "OPENED_USED", "DAMAGED", "MISSING_PARTS"];
export const CLAIM_STATUSES = ["CLAIMED", "PENDING", "APPROVED", "RECEIVED", "REJECTED"];
/** Statuses the user may rename in Settings. */
export const RENAMABLE = [...ORDER_VIEW_STATUSES, ...RETURN_STATUSES, ...CONDITIONS, ...CLAIM_STATUSES];
export const labelOf = (code: string | null | undefined, s?: Settings) => (code ? s?.statusLabels[code] || LABELS[code]?.[0] || code.toLowerCase().replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()) : "–");
export const toneOf = (code: string): Tone => LABELS[code]?.[1] ?? "plain";
