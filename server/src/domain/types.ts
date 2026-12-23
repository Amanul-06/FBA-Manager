/**
 * Plain records as the business logic sees them.
 * Money is an exact decimal string. Dates are "YYYY-MM-DD" strings.
 */
export type Money = string;
export type Day = string;

export type Location = "OWN" | "AMAZON";
export type OrderStatus = "ORDERED" | "IN_TRANSIT" | "DELIVERED" | "CANCELLED";
export type DisplayOrderStatus = "ORDERED" | "IN_TRANSIT" | "DELIVERED_OPEN" | "DELIVERED_CLOSED" | "CANCELLED";
export type ReturnStatus =
  | "RETURN_REQUESTED" | "RETURN_APPROVED" | "RETURN_IN_TRANSIT" | "RETURN_RECEIVED"
  | "REFUND_PENDING" | "REFUNDED" | "REFUNDED_NOT_RETURNED" | "RETURN_REJECTED";
export type ReturnCondition = "UNDER_INSPECTION" | "SELLABLE" | "OPENED_USED" | "DAMAGED" | "MISSING_PARTS";
export type ReimbursementStatus = "CLAIMED" | "PENDING" | "APPROVED" | "RECEIVED" | "REJECTED";
/** REFUNDED_NOT_RETURNED claims are always per order: one claim covers the whole order. */
export type ReimbursementKind = "REFUNDED_NOT_RETURNED" | "LOST_OR_DAMAGED" | "OTHER";
export type TxnType =
  | "PURCHASE_RECEIPT" | "DISPATCH_OUT" | "DISPATCH_IN" | "DISPATCH_SHORTAGE" | "SALE" | "SALE_REVERSAL"
  | "RETURN_RESTOCK" | "RETURN_RESTOCK_REVERSAL" | "ADJUSTMENT";

interface Base { id: string; createdAt: string; updatedAt?: string }

export interface Product extends Base { name: string; description: string | null; archivedAt: string | null }
export interface Variant extends Base {
  productId: string; name: string; sku: string;
  sellingPrice: Money; feePercent: Money; feeFixed: Money; gstRate: Money; packagingCost: Money;
  plannedQty: number; reorderLevel: number; archivedAt: string | null;
}
export interface PurchaseLine { id: string; variantId: string; quantity: number; unitCost: Money }
export interface PurchaseBatch extends Base {
  reference: string; purchaseDate: Day; receivedDate: Day | null; supplierName: string; supplierReference: string | null;
  shippingTotal: Money; dutiesTotal: Money; gstInDuties: Money; otherTotal: Money; notes: string | null; lines: PurchaseLine[];
}
export interface DispatchLine {
  id: string; batchId: string; purchaseLineId: string; variantId: string; quantity: number; receivedQuantity: number | null;
}
export interface Dispatch extends Base {
  reference: string; dispatchDate: Day; destination: string | null; trackingRef: string | null; shippingTotal: Money;
  receivedDate: Day | null; notes: string | null; lines: DispatchLine[];
}
export interface InventoryTxn extends Base {
  date: Day; type: TxnType; location: Location; quantity: number; variantId: string;
  purchaseLineId: string; dispatchLineId: string | null; refType: string; refId: string; refLabel: string; note: string | null;
}
export interface Adjustment extends Base {
  reference: string; date: Day; kind: "INCREASE" | "DECREASE" | "RECALL"; location: Location; variantId: string;
  purchaseLineId: string; dispatchLineId: string | null; quantity: number; reason: string; notes: string | null;
  allowNegative: boolean; createdBy: string | null;
}
export interface Allocation { purchaseLineId: string; dispatchLineId: string | null; quantity: number }
export interface OrderItem {
  id: string; variantId: string; quantity: number; unitPrice: Money; gstRate: Money; feePercent: Money; feeFixed: Money;
  actualFee: Money | null; packagingCost: Money; miscCost: Money; allocations: Allocation[];
}
export interface Order extends Base {
  serial: number; amazonOrderId: string; orderDate: Day; customerName: string | null; paymentMode: string | null;
  address: string | null; pincode: string | null; state: string | null; status: OrderStatus; shipFrom: Location;
  deliveryDate: Day | null; returnWindowEndOverride: Day | null; notes: string | null;
  amazonAmountReceived: Money | null; amazonShippingCost: Money; shippingAlreadyDeducted: boolean; taxPaidOverride: Money | null;
  settlementId: string | null; items: OrderItem[];
}
export interface ProductNumberEvent { type: string; amazonOrderId: string; sku: string; reason: string | null; at: string }
export interface ProductNumber {
  id: number; status: "ACTIVE" | "RELEASED"; orderId: string | null; orderItemId: string | null; events: ProductNumberEvent[];
}
export interface Return extends Base {
  reference: string; orderId: string; orderItemId: string; returnDate: Day; quantity: number; status: ReturnStatus;
  receivedDate: Day | null; condition: ReturnCondition | null; refundAmount: Money | null; returnFees: Money;
  stockApproved: boolean; approvedAt: string | null; restockQuantity: number; restockLocation: Location; notes: string | null;
}
export interface Reimbursement extends Base {
  reference: string; kind: ReimbursementKind; orderId: string | null; variantId: string | null; claimDate: Day; reason: string; claimAmount: Money;
  approvedAmount: Money | null; amountReceived: Money | null; receivedDate: Day | null; status: ReimbursementStatus;
  includedInAmazonReceipt: boolean; settlementId: string | null; notes: string | null;
}
export interface Settlement extends Base {
  reference: string; kind: "ORDERS" | "PERIOD"; date: Day; periodStart: Day | null; periodEnd: Day | null;
  amazonAmount: Money | null; shippingCost: Money | null; shippingAlreadyDeducted: boolean; gst: Money | null;
  taxPaidOverride: Money | null; notes: string | null;
}
export interface UnclePayment extends Base {
  reference: string; date: Day; amount: Money; method: string | null; notes: string | null;
  allocations: { settlementId: string; amount: Money }[];
}
export interface Expense extends Base {
  date: Day; category: string; description: string; orderId: string | null; batchId: string | null;
  amountBeforeGst: Money; gst: Money; totalPaid: Money; paidBy: string | null; alreadyCounted: boolean; notes: string | null;
}
export interface TaxRecord extends Base {
  date: Day; type: string; referenceId: string | null; variantId: string | null; taxableValue: Money;
  gstCollected: Money; gstPaid: Money; taxPaidOverride: Money | null; notes: string | null;
}

export interface AppSettings {
  businessName: string;
  currency: string;
  uncleName: string;
  returnWindowDays: number;
  defaultGstRate: string;
  defaultFeePercent: string;
  defaultFeeFixed: string;
  expenseCategories: string[];
  paymentModes: string[];
  /** Subtract GST on sales in profit and loss */
  deductGstInProfit: boolean;
  /** Subtract the order-level Amazon delivery cost in profit and loss */
  deductAmazonShippingInProfit: boolean;
  /** Default for the "delivery already deducted" tick box */
  shippingAlreadyDeductedDefault: boolean;
  /** GST paid on purchases and expenses can be claimed back, so it is not a cost */
  claimInputGst: boolean;
  /** Give a returned unit's product number to the next sale */
  reuseReturnedNumbers: boolean;
  /** Renamed status labels, by status code */
  statusLabels: Record<string, string>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  businessName: "My FBA Business",
  currency: "INR",
  uncleName: "Uncle",
  returnWindowDays: 10,
  defaultGstRate: "18",
  defaultFeePercent: "0",
  defaultFeeFixed: "0",
  expenseCategories: ["Packaging", "Storage", "Advertising", "Software", "Travel", "Other"],
  paymentModes: ["Prepaid", "Cash on Delivery", "UPI", "Card", "Net Banking"],
  deductGstInProfit: true,
  deductAmazonShippingInProfit: true,
  shippingAlreadyDeductedDefault: false,
  claimInputGst: false,
  reuseReturnedNumbers: true,
  statusLabels: {},
};

/** Everything the calculations need, loaded once per request. */
export interface World {
  settings: AppSettings;
  products: Product[];
  variants: Variant[];
  batches: PurchaseBatch[];
  dispatches: Dispatch[];
  txns: InventoryTxn[];
  adjustments: Adjustment[];
  orders: Order[];
  numbers: ProductNumber[];
  returns: Return[];
  reimbursements: Reimbursement[];
  settlements: Settlement[];
  payments: UnclePayment[];
  expenses: Expense[];
  taxRecords: TaxRecord[];
}
