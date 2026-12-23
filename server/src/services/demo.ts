/** Realistic sample business, created through the same services as real entries. */
import { addDays, today } from "../domain/status.js";
import type { Order, PurchaseBatch, Variant } from "../domain/types.js";
import { transaction } from "../db/connection.js";
import { adjustmentInput, createAdjustmentTx } from "./adjustments.js";
import { createVariant, saveProduct, variantInput } from "./catalogue.js";
import type { Actor } from "./common.js";
import * as F from "./finance.js";
import * as P from "./purchasing.js";
import * as S from "./sales.js";

/** The user's own first products, used by the sample data and by `npm run db:init`. */
export const STARTER_VARIANTS = [
  { name: "iPad Air 11-inch", sku: "AIR-11", plannedQty: 20 },
  { name: "iPad Air 13-inch", sku: "AIR-13", plannedQty: 7 },
  { name: "iPad Pro 11-inch", sku: "PRO-11", plannedQty: 10 },
  { name: "iPad Pro 13-inch", sku: "PRO-13", plannedQty: 13 },
];

export async function loadDemoData(actor: Actor) {
  const now = today();
  const d = (n: number) => addDays(now, n - 100); // day 0 = 100 days ago
  const product = await saveProduct(actor, null, { name: "Magnetic Paper-Feel Screen Protector", description: "Sample data" });
  const price: Record<string, string> = { "AIR-11": "1499", "AIR-13": "1899", "PRO-11": "1599", "PRO-13": "1999" };
  const variants: Record<string, Variant> = {};
  await transaction(async (tx) => {
    for (const v of STARTER_VARIANTS)
      variants[v.sku] = await createVariant(tx, actor, product.id, variantInput.parse({ ...v, sellingPrice: price[v.sku], feePercent: "11", feeFixed: "78", gstRate: "18", packagingCost: "15", reorderLevel: 4 }));
  });
  const vid = (sku: string) => variants[sku]!.id;

  const batch = (ref: string, day: number, arrives: number | null, ship: string, duty: string, gst: string, lines: [string, number, string][]) =>
    P.saveBatch(actor, null, P.batchInput.parse({ reference: ref, purchaseDate: d(day), receivedDate: arrives === null ? null : d(arrives), supplierName: "Shenzhen Clearfilm Co.", supplierReference: `SO-${ref.slice(-1)}7741`, shippingTotal: ship, dutiesTotal: duty, gstInDuties: gst, otherTotal: "0", notes: null, lines: lines.map(([s, quantity, unitCost]) => ({ variantId: vid(s), quantity, unitCost })) }));
  const send = (ref: string, day: number, ship: string, b: PurchaseBatch, lines: [string, number, number | null][], got: number | null) =>
    P.saveDispatch(actor, null, P.dispatchInput.parse({ reference: ref, dispatchDate: d(day), destination: "BLR7, Bengaluru", trackingRef: null, shippingTotal: ship, receivedDate: got === null ? null : d(got), notes: null, lines: lines.map(([s, quantity, receivedQuantity]) => ({ purchaseLineId: b.lines.find((l) => l.variantId === vid(s))!.id, quantity, receivedQuantity })) }));

  const b1 = await batch("ALI-001", 0, 12, "2000", "3000", "1100", [["AIR-11", 20, "310"], ["AIR-13", 7, "390"], ["PRO-11", 10, "325"], ["PRO-13", 13, "410"]]);
  await send("DSP-001", 14, "1000", b1, [["AIR-11", 16, 16], ["AIR-13", 6, 6], ["PRO-11", 8, 8], ["PRO-13", 10, 10]], 18);
  const b2 = await batch("ALI-002", 52, 66, "1450", "2100", "760", [["AIR-11", 16, "302"], ["PRO-13", 12, "405"]]);
  await send("DSP-002", 70, "720", b2, [["AIR-11", 12, 11], ["PRO-13", 8, 8]], 75);
  await send("DSP-003", 97, "260", b1, [["AIR-13", 1, null], ["PRO-11", 2, null]], null);

  const people: [string, string, string, string, string][] = [
    ["Ananya Rao", "14 Lake View Road, Jayanagar, Bengaluru", "560041", "Karnataka", "Prepaid"], ["Rohit Mehta", "B-203 Shanti Heights, Andheri East, Mumbai", "400069", "Maharashtra", "UPI"],
    ["Farhan Qureshi", "7/2 Park Circus Avenue, Kolkata", "700017", "West Bengal", "Cash on Delivery"], ["Meera Iyer", "22 Gandhi Nagar 3rd Street, Adyar, Chennai", "600020", "Tamil Nadu", "Card"],
    ["Karan Singh", "Plot 48, Sector 15, Gurugram", "122001", "Haryana", "UPI"], ["Priya Das", "Flat 5C, Salt Lake Sector II, Kolkata", "700091", "West Bengal", "Prepaid"],
    ["Joseph Mathew", "Rose Villa, Kakkanad, Kochi", "682030", "Kerala", "Card"], ["Sneha Kulkarni", "11 Prabhat Road, Pune", "411004", "Maharashtra", "Prepaid"],
  ];
  let n = 0;
  type Opt = Partial<{ paid: string; ship: string; fee: string[]; tax: string; status: string; delivered: number | null; already: boolean }>;
  const order = (day: number, items: [string, number][], o: Opt = {}): Promise<Order> => {
    const p = people[n % people.length]!;
    n++;
    const delivered = o.delivered === null ? null : d(o.delivered ?? day + 3);
    return S.saveOrder(actor, null, S.orderInput.parse({
      amazonOrderId: `40${n % 9}-${String(7301846 + n * 91733).slice(0, 7)}-${String(2210457 + n * 77351).slice(0, 7)}`, orderDate: d(day), customerName: p[0], address: p[1], pincode: p[2], state: p[3], paymentMode: p[4],
      status: o.status ?? "DELIVERED", shipFrom: "AMAZON", deliveryDate: delivered, returnWindowEndOverride: null, notes: null, amazonAmountReceived: o.paid ?? null, amazonShippingCost: o.ship ?? "0", shippingAlreadyDeducted: o.already ?? false, taxPaidOverride: o.tax ?? null,
      items: items.map(([s, quantity], i) => ({ id: null, variantId: vid(s), quantity, unitPrice: price[s], gstRate: null, actualFee: o.fee?.[i] ?? null, packagingCost: null, miscCost: "0" })),
    }));
  };
  const ret = (o: Order, day: number, x: object, item = 0) => S.saveReturn(actor, null, S.returnInput.parse({ reference: null, orderItemId: o.items[item]!.id, returnDate: d(day), quantity: 1, status: "REFUNDED", receivedDate: d(day + 4), condition: "SELLABLE", refundAmount: null, returnFees: "40", stockApproved: true, restockQuantity: 1, restockLocation: "AMAZON", notes: null, ...x }));

  const o1 = await order(19, [["AIR-11", 1]], { paid: "1266", ship: "62", fee: ["233"] });
  const o2 = await order(21, [["AIR-11", 1], ["PRO-13", 2]], { paid: "4850", ship: "118", fee: ["240", "571"] });
  const o3 = await order(24, [["PRO-11", 1]], { paid: "1351", ship: "62", fee: ["248"] });
  const o4 = await order(27, [["AIR-13", 1]], { paid: "0", ship: "0" });
  await ret(o4, 33, { condition: "SELLABLE" });
  const o5 = await order(31, [["AIR-11", 2]], { paid: "2546", ship: "80", fee: ["452"], tax: "440" });
  const o6 = await order(35, [["PRO-13", 1]], { paid: "0", ship: "0" });
  await ret(o6, 41, { status: "REFUNDED_NOT_RETURNED", receivedDate: null, condition: null, stockApproved: false, restockQuantity: 0, returnFees: "0", notes: "Customer refunded, parcel never came back" });
  const o7 = await order(39, [["AIR-13", 1]], { paid: "1610", ship: "70", fee: ["289"] });
  const o8 = await order(42, [["PRO-11", 2]], { paid: "1345", ship: "84", fee: ["430"] });
  await ret(o8, 48, { condition: "DAMAGED", restockQuantity: 0, returnFees: "55", notes: "Film creased, box open" });
  const o9 = await order(46, [["AIR-11", 1]], { paid: "1270", ship: "0", fee: ["229"], already: true });
  await order(49, [["PRO-13", 1]], { status: "CANCELLED", delivered: null });
  const o11 = await order(53, [["PRO-13", 1]], { paid: "1701", ship: "70", fee: ["298"] });
  const o12 = await order(57, [["AIR-11", 1]], { paid: "1262", ship: "62", fee: ["237"] });
  const o13 = await order(61, [["AIR-13", 1]], { paid: "1608", ship: "70", fee: ["291"] });
  const o14 = await order(66, [["AIR-11", 2], ["PRO-11", 1]], { paid: "3900", ship: "124", fee: ["461", "252"] });
  await order(71, [["PRO-13", 2]], { paid: "3410", ship: "96", fee: ["588"] });
  await order(75, [["AIR-11", 1]], { paid: "1264", ship: "62", fee: ["235"] });
  await order(77, [["AIR-11", 1]]);
  const o18 = await order(81, [["PRO-13", 1]]);
  await ret(o18, 88, { status: "RETURN_RECEIVED", condition: "UNDER_INSPECTION", stockApproved: false, restockQuantity: 0 });
  const o19 = await order(84, [["AIR-11", 1]]);
  await ret(o19, 90, { status: "REFUNDED_NOT_RETURNED", receivedDate: null, condition: null, stockApproved: false, restockQuantity: 0, returnFees: "0" });
  await order(87, [["PRO-13", 1]]);
  await order(90, [["AIR-11", 2]]);
  await order(93, [["PRO-13", 1]]);
  await order(95, [["AIR-11", 1]], { delivered: null, status: "IN_TRANSIT" });
  await order(98, [["PRO-11", 1]], { delivered: null, status: "ORDERED" });

  const settle = (x: object) => F.saveSettlement(actor, null, F.settlementInput.parse({ reference: null, periodStart: null, periodEnd: null, amazonAmount: null, shippingCost: null, gst: null, taxPaidOverride: null, notes: null, ...x }));
  const s1 = await settle({ kind: "ORDERS", date: d(34), orderIds: [o1, o2, o3].map((o) => o.id) });
  const s2 = await settle({ kind: "ORDERS", date: d(55), orderIds: [o5, o7, o9].map((o) => o.id) });
  const s3 = await settle({ kind: "PERIOD", date: d(74), periodStart: d(41), periodEnd: d(67), amazonAmount: "9816", shippingCost: "410", gst: "1713", orderIds: [o8, o11, o12, o13, o14].map((o) => o.id), notes: "Consolidated Amazon statement" });
  const pay = (day: number, amount: string, to: [string, string][]) => F.savePayment(actor, null, F.paymentInput.parse({ reference: null, date: d(day), amount, method: "UPI", notes: null, allocations: to.map(([settlementId, a]) => ({ settlementId, amount: a })) }));
  await pay(38, "5000", [[s1.id, "5000"]]);
  await pay(60, "6000", [[s1.id, "913.90"], [s2.id, "3400"]]);
  await pay(82, "5000", [[s3.id, "5000"]]);

  await F.saveReimbursement(actor, null, F.reimbursementInput.parse({ reference: null, kind: "REFUNDED_NOT_RETURNED", orderId: o6.id, variantId: null, claimDate: d(80), reason: "Refunded, product not returned in 45 days", claimAmount: "1700", approvedAmount: "1580", amountReceived: "1580", receivedDate: d(86), status: "RECEIVED", includedInAmazonReceipt: false, settlementId: null, notes: null }));
  await F.saveReimbursement(actor, null, F.reimbursementInput.parse({ reference: null, kind: "LOST_OR_DAMAGED", orderId: null, variantId: vid("AIR-11"), claimDate: d(78), reason: "Unit lost at the warehouse (DSP-002)", claimAmount: "450", approvedAmount: null, amountReceived: null, receivedDate: null, status: "PENDING", notes: null, settlementId: null }));

  const spend = (day: number, category: string, description: string, amount: string, gst: string) => F.saveExpense(actor, null, F.expenseInput.parse({ date: d(day), category, description, orderId: null, batchId: null, amountBeforeGst: amount, gst, paidBy: "Me", notes: null }));
  await spend(13, "Packaging", "Label rolls and tape", "420", "75.60");
  await spend(26, "Advertising", "Amazon Sponsored Products", "900", "162");
  await spend(58, "Advertising", "Amazon Sponsored Products", "1100", "198");
  await spend(73, "Travel", "Courier office trips", "240", "0");
  await spend(88, "Storage", "Amazon monthly storage", "185", "33.30");

  await transaction((tx) => createAdjustmentTx(tx, actor, adjustmentInput.parse({ reference: null, date: d(68), kind: "DECREASE", location: "OWN", purchaseLineId: b2.lines.find((l) => l.variantId === vid("PRO-13"))!.id, dispatchLineId: null, quantity: 1, reason: "Damaged on arrival", notes: null })));
}
