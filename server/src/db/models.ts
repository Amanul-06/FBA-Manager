import { randomUUID } from "node:crypto";
import mongoose, { Schema, type Model, type SchemaDefinition } from "mongoose";

const money = { type: Schema.Types.Decimal128, required: true, default: "0" };
const moneyOrNull = { type: Schema.Types.Decimal128, default: null };
const text = { type: String, required: true };
const textOrNull = { type: String, default: null };
const day = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };
const dayOrNull = { type: String, default: null, match: /^\d{4}-\d{2}-\d{2}$/ };
const count = { type: Number, required: true, validate: Number.isInteger };
const flag = { type: Boolean, required: true, default: false };
const oneOf = (...values: string[]) => ({ type: String, required: true, enum: values });

const sub = (def: SchemaDefinition) => new Schema(def, { _id: false, id: false });
const LOCATIONS = ["OWN", "AMAZON"];

function model(name: string, collection: string, def: SchemaDefinition, indexes: [Record<string, 1 | -1>, object?][] = []) {
  const s = new Schema({ _id: { type: String, default: randomUUID }, ...def }, { timestamps: true, versionKey: false, collection, id: false });
  for (const [fields, opts] of indexes) s.index(fields, opts);
  return mongoose.model(name, s) as unknown as Model<any>;
}

export const User = model("User", "users", {
  email: { ...text, unique: true }, name: text, passwordHash: text, role: oneOf("OWNER", "MANAGER", "VIEWER"),
});
export const Session = model("Session", "sessions", { tokenHash: { ...text, unique: true }, userId: text, expiresAt: { type: Date, required: true } },
  [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]]);
export const Setting = model("Setting", "settings", { value: Schema.Types.Mixed });
/** Failed sign-ins per address. Kept in the database so the limit holds when several copies of the server run. */
export const LoginLimit = model("LoginLimit", "loginLimits", { hits: { type: Number, required: true }, resetAt: { type: Date, required: true } }, [[{ resetAt: 1 }, { expireAfterSeconds: 0 }]]);
/** Touched by every write transaction so stock, numbering and money changes run one at a time. */
export const Lock = model("Lock", "locks", { n: { type: Number, default: 0 }, schema: String });

export const Product = model("Product", "products", { name: { ...text, unique: true }, description: textOrNull, archivedAt: { type: Date, default: null } });
export const Variant = model("Variant", "variants", {
  productId: text, name: text, sku: { ...text, unique: true }, sellingPrice: money, feePercent: money, feeFixed: money,
  gstRate: money, packagingCost: money, plannedQty: count, reorderLevel: count, archivedAt: { type: Date, default: null },
}, [[{ productId: 1 }]]);

export const PurchaseBatch = model("PurchaseBatch", "purchaseBatches", {
  reference: { ...text, unique: true }, purchaseDate: day, receivedDate: dayOrNull, supplierName: text, supplierReference: textOrNull,
  shippingTotal: money, dutiesTotal: money, gstInDuties: money, otherTotal: money, notes: textOrNull,
  lines: [sub({ id: text, variantId: text, quantity: count, unitCost: money })],
});
export const Dispatch = model("Dispatch", "dispatches", {
  reference: { ...text, unique: true }, dispatchDate: day, destination: textOrNull, trackingRef: textOrNull, shippingTotal: money,
  receivedDate: dayOrNull, notes: textOrNull,
  lines: [sub({ id: text, batchId: text, purchaseLineId: text, variantId: text, quantity: count, receivedQuantity: { type: Number, default: null } })],
});
/** Append-only. Current stock is always the sum of these rows. */
export const InventoryTxn = model("InventoryTxn", "inventoryTransactions", {
  date: day,
  type: oneOf("PURCHASE_RECEIPT", "DISPATCH_OUT", "DISPATCH_IN", "DISPATCH_SHORTAGE", "SALE", "SALE_REVERSAL", "RETURN_RESTOCK", "RETURN_RESTOCK_REVERSAL", "ADJUSTMENT"),
  location: oneOf(...LOCATIONS), quantity: count, variantId: text, purchaseLineId: text, dispatchLineId: textOrNull,
  refType: text, refId: text, refLabel: text, note: textOrNull,
}, [[{ variantId: 1, location: 1 }], [{ refType: 1, refId: 1 }]]);
export const Adjustment = model("Adjustment", "stockAdjustments", {
  reference: { ...text, unique: true }, date: day, kind: oneOf("INCREASE", "DECREASE", "RECALL"), location: oneOf(...LOCATIONS),
  variantId: text, purchaseLineId: text, dispatchLineId: textOrNull, quantity: count, reason: text, notes: textOrNull,
  allowNegative: flag, createdBy: textOrNull,
});

export const Order = model("Order", "orders", {
  serial: { ...count, unique: true }, amazonOrderId: { ...text, unique: true }, orderDate: day,
  customerName: textOrNull, paymentMode: textOrNull, address: textOrNull, pincode: textOrNull, state: textOrNull,
  status: oneOf("ORDERED", "IN_TRANSIT", "DELIVERED", "CANCELLED"), shipFrom: oneOf(...LOCATIONS),
  deliveryDate: dayOrNull, returnWindowEndOverride: dayOrNull, notes: textOrNull,
  amazonAmountReceived: moneyOrNull, amazonShippingCost: money, shippingAlreadyDeducted: flag, taxPaidOverride: moneyOrNull,
  settlementId: textOrNull,
  items: [sub({
    id: text, variantId: text, quantity: count, unitPrice: money, gstRate: money, feePercent: money, feeFixed: money,
    actualFee: moneyOrNull, packagingCost: money, miscCost: money,
    allocations: [sub({ purchaseLineId: text, dispatchLineId: textOrNull, quantity: count })],
  })],
}, [[{ orderDate: -1 }], [{ settlementId: 1 }]]);
/** `_id` is the product number itself, so a number can never exist twice. */
export const ProductNumber = model("ProductNumber", "productNumbers", {
  _id: { type: Number, required: true }, status: oneOf("ACTIVE", "RELEASED"), orderId: textOrNull, orderItemId: textOrNull,
  events: [sub({ type: text, amazonOrderId: text, sku: text, reason: textOrNull, at: text })],
}, [[{ orderItemId: 1 }]]);
export const Return = model("Return", "returns", {
  reference: { ...text, unique: true }, orderId: text, orderItemId: text, returnDate: day, quantity: count,
  status: oneOf("RETURN_REQUESTED", "RETURN_APPROVED", "RETURN_IN_TRANSIT", "RETURN_RECEIVED", "REFUND_PENDING", "REFUNDED", "REFUNDED_NOT_RETURNED", "RETURN_REJECTED"),
  receivedDate: dayOrNull,
  condition: { type: String, default: null, enum: ["UNDER_INSPECTION", "SELLABLE", "OPENED_USED", "DAMAGED", "MISSING_PARTS", null] },
  refundAmount: moneyOrNull, returnFees: money, stockApproved: flag, approvedAt: { type: Date, default: null },
  restockQuantity: count, restockLocation: oneOf(...LOCATIONS), notes: textOrNull,
}, [[{ orderId: 1 }]]);

export const Reimbursement = model("Reimbursement", "reimbursements", {
  reference: { ...text, unique: true }, kind: oneOf("REFUNDED_NOT_RETURNED", "LOST_OR_DAMAGED", "OTHER"), orderId: textOrNull, variantId: textOrNull, claimDate: day, reason: text,
  claimAmount: money, approvedAmount: moneyOrNull, amountReceived: moneyOrNull, receivedDate: dayOrNull,
  status: oneOf("CLAIMED", "PENDING", "APPROVED", "RECEIVED", "REJECTED"), includedInAmazonReceipt: flag, settlementId: textOrNull, notes: textOrNull,
});
export const Settlement = model("Settlement", "settlements", {
  reference: { ...text, unique: true }, kind: oneOf("ORDERS", "PERIOD"), date: day, periodStart: dayOrNull, periodEnd: dayOrNull,
  amazonAmount: moneyOrNull, shippingCost: moneyOrNull, shippingAlreadyDeducted: flag, gst: moneyOrNull, taxPaidOverride: moneyOrNull, notes: textOrNull,
});
export const UnclePayment = model("UnclePayment", "unclePayments", {
  reference: { ...text, unique: true }, date: day, amount: money, method: textOrNull, notes: textOrNull,
  allocations: [sub({ settlementId: text, amount: money })],
});
export const Expense = model("Expense", "expenses", {
  date: day, category: text, description: text, orderId: textOrNull, batchId: textOrNull, amountBeforeGst: money, gst: money,
  totalPaid: money, paidBy: textOrNull, alreadyCounted: flag, notes: textOrNull,
}, [[{ date: -1 }]]);
export const TaxRecord = model("TaxRecord", "taxRecords", {
  date: day, type: text, referenceId: textOrNull, variantId: textOrNull, taxableValue: money, gstCollected: money, gstPaid: money,
  taxPaidOverride: moneyOrNull, notes: textOrNull,
});

export const Activity = model("Activity", "activityLogs", {
  userName: text, action: text, entityType: text, entityId: textOrNull, summary: text, before: Schema.Types.Mixed, after: Schema.Types.Mixed,
}, [[{ createdAt: -1 }]]);
export const Snapshot = model("Snapshot", "backupSnapshots", { reason: text, records: count, data: Buffer });

/** Business collections, in the order used by backup and restore. Accounts are left out on purpose. */
export const BUSINESS_MODELS = {
  settings: Setting, products: Product, variants: Variant, purchaseBatches: PurchaseBatch, dispatches: Dispatch,
  orders: Order, productNumbers: ProductNumber, returns: Return, settlements: Settlement, unclePayments: UnclePayment,
  reimbursements: Reimbursement, expenses: Expense, taxRecords: TaxRecord, stockAdjustments: Adjustment,
  inventoryTransactions: InventoryTxn, activityLogs: Activity,
} as const;
export const ALL_MODELS = [User, Session, LoginLimit, Lock, Snapshot, ...Object.values(BUSINESS_MODELS)];
