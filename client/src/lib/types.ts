/** Shapes returned by the API. Money is a decimal string, dates are YYYY-MM-DD. */
type M = string;
export interface Settings {
  businessName: string; currency: string; uncleName: string; returnWindowDays: number; defaultGstRate: M; defaultFeePercent: M; defaultFeeFixed: M;
  expenseCategories: string[]; paymentModes: string[]; deductGstInProfit: boolean; deductAmazonShippingInProfit: boolean;
  shippingAlreadyDeductedDefault: boolean; claimInputGst: boolean; reuseReturnedNumbers: boolean; statusLabels: Record<string, string>;
}
export interface User { name: string; email: string; role: "OWNER" | "MANAGER" | "VIEWER" }
export interface PriceCheck { unitCost: M; gst: M; fees: M; packaging: M; profit: M; marginPercent: M; breakEven: M | null; basis: string }
export interface Variant {
  id: string; productId: string; name: string; sku: string; sellingPrice: M; feePercent: M; feeFixed: M; gstRate: M; packagingCost: M; plannedQty: number; reorderLevel: number;
  archivedAt: string | null; stock: number; own: number; amazon: number; returned: number; unitsSold: number; totalSales: M; netProfit: M; priceCheck: PriceCheck | null; soldLast30: number; daysLeft: number | null;
}
export interface Product { id: string; name: string; description: string | null; archivedAt: string | null; variants: Variant[] }
export interface PurchaseLine { id: string; variantId: string; sku: string; variantName: string; quantity: number; unitCost: M; sharedPerUnit: M; unitAcquisition: M; lineCost: M; dispatched: number; atOwn: number; atAmazon: number }
export interface Purchase {
  id: string; reference: string; purchaseDate: string; receivedDate: string | null; supplierName: string; supplierReference: string | null; shippingTotal: M; dutiesTotal: M; gstInDuties: M; otherTotal: M; notes: string | null;
  lines: PurchaseLine[]; units: number; productCost: M; sharedTotal: M; totalCost: M; shippingPerUnit: M; dutyPerUnit: M; otherPerUnit: M; dispatchedUnits: number; ownUnits: number;
}
export interface DispatchLine { id: string; purchaseLineId: string; variantId: string; sku: string; variantName: string; batchReference: string; quantity: number; receivedQuantity: number | null; unitAcquisition: M; unitLanded: M }
export interface Dispatch { id: string; reference: string; dispatchDate: string; destination: string | null; trackingRef: string | null; shippingTotal: M; receivedDate: string | null; notes: string | null; lines: DispatchLine[]; units: number; shippingPerUnit: M; confirmed: boolean; receivedUnits: number | null; batches: string }
export interface StockRow { id: string; sku: string; name: string; productName?: string; reference?: string; purchaseDate?: string; low?: boolean; reorderLevel?: number; daysLeft?: number | null; soldLast30?: number; purchased: number; incoming: number; own: number; amazon: number; available: number; dispatched: number; amazonConfirmed: number; awaitingConfirmation: number; lostInTransit: number; sold: number; returned: number; damaged: number; inspecting: number; refundedNotReturned: number; value: M }
export interface StockLayer { key: string; location: "OWN" | "AMAZON"; variantId: string; purchaseLineId: string; dispatchLineId: string | null; quantity: number; sku: string; name: string; batchReference: string; dispatchReference: string | null; unitCost: M }
export interface Movement { id: string; date: string; type: string; location: "OWN" | "AMAZON"; quantity: number; sku: string; batchReference: string; dispatchReference: string | null; refType: string; refId: string; refLabel: string; note: string | null; createdAt: string }
export interface Adjustment { id: string; reference: string; date: string; kind: string; location: "OWN" | "AMAZON"; sku: string; batchReference: string; quantity: number; reason: string; notes: string | null; allowNegative: boolean; createdBy: string | null }
export interface Inventory { byVariant: StockRow[]; byBatch: StockRow[]; layers: StockLayer[]; movements: Movement[]; adjustments: Adjustment[] }
export interface OrderItem {
  id: string; variantId: string; sku: string; variantName: string; productName: string; quantity: number; keptQuantity: number; unitPrice: M; gstRate: M; actualFee: M | null; packagingCost: M; miscCost: M;
  totalBusiness: M; totalSales: M; gst: M; estimatedFees: M; feesUsed: M; feesAreEstimated: boolean; productCost: M; amazonShipping: M; returnStockLoss: M; returnFees: M; refundRetained: M; returnLosses: M; reimbursement: M; profit: M;
  productNumbers: number[]; returns: { id: string; reference: string; status: string; quantity: number }[];
}
export interface Order {
  id: string; serial: number; amazonOrderId: string; orderDate: string; customerName: string | null; paymentMode: string | null; address: string | null; pincode: string | null; state: string | null; status: string; displayStatus: string; shipFrom: "OWN" | "AMAZON";
  deliveryDate: string | null; returnWindowEndOverride: string | null; returnWindowEnd: string | null; notes: string | null; amazonAmountReceived: M | null; amazonShippingCost: M; shippingAlreadyDeducted: boolean; taxPaidOverride: M | null; settlementId: string | null;
  gstCalculated: M; gstUsed: M; gstOverridden: boolean; totalBusiness: M; totalSales: M; feesUsed: M; feesAreEstimated: boolean; reimbursement: M; profit: M; units: number; returnStatus: string | null; returnCount: number;
  settlementAmount: M; settlementReference: string | null; settlementKind: string | null; settlementState: string | null; settlementDate: string | null; receivedFromUncle: M | null; outstanding: M | null; items: OrderItem[];
}
export interface Return { id: string; reference: string; orderId: string; orderItemId: string; amazonOrderId: string; customerName: string | null; sku: string; variantName: string; returnDate: string; quantity: number; status: string; receivedDate: string | null; condition: string | null; refundAmount: M | null; refundUsed: M; returnFees: M; stockApproved: boolean; restockQuantity: number; restockLocation: "OWN" | "AMAZON"; notes: string | null; needsInspection: boolean }
export interface Reimbursement { id: string; reference: string; kind: string; orderId: string | null; variantId: string | null; amazonOrderId: string | null; sku: string | null; claimDate: string; reason: string; claimAmount: M; approvedAmount: M | null; amountReceived: M | null; receivedDate: string | null; status: string; includedInAmazonReceipt: boolean; settlementId: string | null; settlementReference: string | null; notes: string | null }
export interface MoneyPosition { amazonReceived: M; due: M; paid: M; unallocated: M; owed: M; openSettlements: number; openSettlementAmount: M; unsettledOrders: number; unsettledOrderAmount: M }
export interface Settlement {
  id: string; reference: string; kind: "ORDERS" | "PERIOD"; date: string; periodStart: string | null; periodEnd: string | null; amazonAmount: M; shippingCost: M; gst: M; gstOverridden: boolean; taxPaidOverride: M | null; shippingAlreadyDeducted: boolean; notes: string | null;
  typedAmazonAmount: M | null; typedShippingCost: M | null; typedGst: M | null; due: M; paid: M; remaining: M; state: string; orderIds: string[]; orders: { id: string; amazonOrderId: string; orderDate: string; customerName: string | null; amazonAmountReceived: M | null; due: M }[];
  payments: { id: string; reference: string; date: string; amount: M }[]; lastPaymentDate: string | null; ordersDifference: M | null;
}
export interface Payment { id: string; reference: string; date: string; amount: M; method: string | null; notes: string | null; allocated: M; unallocated: M; settlements: { settlementId: string; reference: string; amount: M }[] }
export interface UnsettledOrder { id: string; amazonOrderId: string; orderDate: string; customerName: string | null; status: string; amazonAmountReceived: M | null; due: M }
export interface SettlementData { settlements: Settlement[]; payments: Payment[]; unsettledOrders: UnsettledOrder[]; position: MoneyPosition }
export interface Expense { id: string; date: string; category: string; description: string; orderId: string | null; batchId: string | null; amazonOrderId: string | null; batchReference: string | null; amountBeforeGst: M; gst: M; totalPaid: M; paidBy: string | null; alreadyCounted: boolean; notes: string | null }
export interface TaxRow { id: string; date: string; type: string; reference: string; sku: string; taxableValue: M; gstCollected: M; gstPaid: M; taxPaidOverride: M | null; net: M; notes: string | null; manual: boolean }
export interface Pnl { grossBusiness: M; netSales: M; gst: M; amazonFees: M; estimatedFees: M; productCost: M; packagingCost: M; miscCost: M; amazonShipping: M; returnLosses: M; reimbursements: M; otherExpenses: M; stockLosses: M; netProfit: M; units: M; keptUnits: M; returnedUnits: M; refundedNotReturnedUnits: M }
export interface PnlView { opening: M; closing: M; totals: Pnl; periods: (Pnl & { period: string; cumulative: M })[]; unassigned: Pnl; byVariant: (Pnl & { name: string; margin: M })[]; byProduct: (Pnl & { name: string; margin: M })[]; expensesByCategory: { name: string; amount: M }[] }
export interface AttentionItem { kind: string; tone: "warning" | "critical" | "info"; title: string; detail: string; link: string }
export interface Dashboard {
  grouping: "day" | "week" | "month"; scoped: boolean; totals: Pnl; cumulative: M; series: (Pnl & { period: string; cumulative: M })[];
  stock: { purchased: number; dispatched: number; own: number; amazon: number; value: M; byVariant: { sku: string; own: number; amazon: number }[] };
  byVariant: { sku: string; sales: M; profit: M; units: number; returned: number; notReturned: number }[]; money: MoneyPosition; monthlyExpenses: { month: string; amount: M }[]; settlementHistory: { month: string; due: M; paid: M }[]; attention: AttentionItem[]; empty: boolean;
}
export interface NumberRow { number: number; status: string; amazonOrderId: string | null; orderId: string | null; sku: string | null; events: { type: string; amazonOrderId: string; sku: string; reason: string | null; at: string }[] }
export interface ActivityRow { id: string; createdAt: string; userName: string; action: string; entityType: string; entityId: string | null; summary: string; before: unknown; after: unknown }
export interface Snapshot { id: string; createdAt: string; reason: string; records: number }
export interface ImportResult { total: number; ready: number; failed: number; saved: number; results: { key: string; rows: number[]; summary: string; error: string | null }[] }
