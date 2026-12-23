import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { Ledger } from "../domain/ledger.js";
import { D } from "../domain/money.js";
import type { Day } from "../domain/types.js";
import { dispatchRows, expenseRows, inventoryView, orderRows, pnlView, purchaseRows, reimbursementRows, returnRows, settlementView, taxRows, type Grouping } from "./views.js";

type Kind = "text" | "money" | "int" | "date";
export interface Column { key: string; label: string; kind: Kind }
export interface Table { title: string; subtitle: string; columns: Column[]; rows: Record<string, any>[]; totals: string[] }
export interface Range { from: Day | null; to: Day | null; group: Grouping }

const c = (key: string, label: string, kind: Kind = "text"): Column => ({ key, label, kind });
const within = (r: Range, d: Day) => (!r.from || d >= r.from) && (!r.to || d <= r.to);
const words = (s: string | null | undefined) => (s ? s.toLowerCase().replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()) : "");

interface Def { title: string; columns: Column[]; totals: string[]; rows: (l: Ledger, r: Range) => Record<string, any>[]; pdf?: string[] }

export const REPORTS: Record<string, Def> = {
  sales: {
    title: "Sales report", totals: ["quantity", "totalBusiness", "totalSales", "feesUsed", "gst", "netCost", "profit"],
    pdf: ["orderDate", "amazonOrderId", "sku", "quantity", "productNumbers", "status", "totalBusiness", "totalSales", "feesUsed", "feeType", "gst", "netCost", "profit"],
    columns: [c("serial", "SL No.", "int"), c("orderDate", "Order date", "date"), c("amazonOrderId", "Amazon Order ID"), c("customerName", "Customer"), c("paymentMode", "Payment mode"), c("address", "Address"), c("pincode", "Pincode"), c("state", "State"),
      c("status", "Order status"), c("returnStatus", "Return status"), c("deliveryDate", "Delivery date", "date"), c("returnWindowEnd", "Return window ends", "date"), c("sku", "SKU"), c("variantName", "Variant"), c("quantity", "Qty", "int"), c("unitPrice", "Unit price", "money"),
      c("totalBusiness", "Total business", "money"), c("totalSales", "Total sales", "money"), c("productNumbers", "Product no."), c("estimatedFees", "Estimated fees", "money"), c("actualFees", "Actual fees", "money"), c("feesUsed", "Fees used", "money"), c("feeType", "Fee type"),
      c("gst", "GST", "money"), c("netCost", "Product cost", "money"), c("packagingCost", "Packaging", "money"), c("miscCost", "Misc cost", "money"), c("amazonShipping", "Amazon delivery", "money"), c("returnFees", "Return fees", "money"), c("reimbursement", "Reimbursement", "money"), c("profit", "Profit/Loss", "money")],
    rows: (l, r) => orderRows(l).filter((o) => within(r, o.orderDate)).flatMap((o) => o.items.map((i) => ({
      ...o, ...i, status: words(o.displayStatus), returnStatus: words(i.returns.at(-1)?.status), productNumbers: i.productNumbers.join(", "), feeType: i.feesAreEstimated ? "Estimated" : "Actual",
      netCost: i.productCost.plus(i.returnStockLoss), serial: o.serial }))),
  },
  settlements: {
    title: "Settlement report", totals: ["amazonAmount", "shippingCost", "gst", "due", "paid", "remaining"],
    columns: [c("reference", "Settlement"), c("date", "Date", "date"), c("covers", "Covers"), c("amazonAmount", "Amazon paid", "money"), c("shippingCost", "Delivery cost", "money"), c("delivery", "Delivery"), c("gst", "GST used", "money"), c("due", "Due to me", "money"), c("paid", "Received", "money"), c("remaining", "Balance", "money"), c("lastPaymentDate", "Last paid", "date"), c("state", "Status")],
    rows: (l, r) => settlementView(l).settlements.filter((s) => within(r, s.date)).map((s) => ({ ...s, state: words(s.state), covers: s.kind === "PERIOD" ? `${s.periodStart} to ${s.periodEnd}` : `${s.orders.length} order${s.orders.length === 1 ? "" : "s"}`, delivery: s.kind === "PERIOD" ? (s.shippingAlreadyDeducted ? "Already deducted" : "Subtracted") : "Per order" })),
  },
  payments: {
    title: "Payments received", totals: ["amount", "allocated", "unallocated"],
    columns: [c("reference", "Payment"), c("date", "Date", "date"), c("amount", "Amount", "money"), c("method", "Method"), c("matched", "Settlements"), c("allocated", "Matched", "money"), c("unallocated", "Unmatched", "money"), c("notes", "Notes")],
    rows: (l, r) => settlementView(l).payments.filter((p) => within(r, p.date)).map((p) => ({ ...p, matched: p.settlements.map((s) => s.reference).join(", ") })),
  },
  purchases: {
    title: "Purchase report", totals: ["quantity", "lineCost"],
    pdf: ["reference", "purchaseDate", "supplierName", "sku", "quantity", "unitCost", "sharedPerUnit", "unitAcquisition", "lineCost", "atOwn"],
    columns: [c("reference", "Batch"), c("purchaseDate", "Purchase date", "date"), c("receivedDate", "Arrived", "date"), c("supplierName", "Supplier"), c("supplierReference", "Supplier ref"), c("sku", "SKU"), c("quantity", "Qty", "int"), c("unitCost", "Unit cost", "money"), c("shippingPerUnit", "Shipping/unit", "money"), c("dutyPerUnit", "Duty/unit", "money"), c("otherPerUnit", "Other/unit", "money"), c("sharedPerUnit", "Shared/unit", "money"), c("unitAcquisition", "Acquisition/unit", "money"), c("lineCost", "Line cost", "money"), c("dispatched", "Dispatched", "int"), c("atOwn", "At my location", "int")],
    rows: (l, r) => purchaseRows(l).filter((b) => within(r, b.purchaseDate)).flatMap((b) => b.lines.map((x) => ({ ...b, ...x }))),
  },
  dispatches: {
    title: "Dispatch report", totals: ["quantity", "receivedQuantity"],
    columns: [c("reference", "Dispatch"), c("dispatchDate", "Date", "date"), c("destination", "Warehouse"), c("batchReference", "Batch"), c("sku", "SKU"), c("quantity", "Sent", "int"), c("receivedQuantity", "Received", "int"), c("unitAcquisition", "Acquisition/unit", "money"), c("shippingPerUnit", "Shipping/unit", "money"), c("unitLanded", "Cost at Amazon", "money")],
    rows: (l, r) => dispatchRows(l).filter((d) => within(r, d.dispatchDate)).flatMap((d) => d.lines.map((x) => ({ ...d, ...x }))),
  },
  inventory: {
    title: "Inventory report", totals: ["purchased", "dispatched", "own", "amazon", "sold", "returned", "damaged", "refundedNotReturned", "value"],
    columns: [c("sku", "SKU"), c("name", "Variant"), c("purchased", "Purchased", "int"), c("incoming", "On the way", "int"), c("own", "My location", "int"), c("dispatched", "Dispatched", "int"), c("amazonConfirmed", "Confirmed", "int"), c("amazon", "At Amazon", "int"), c("sold", "Sold", "int"), c("returned", "Returned", "int"), c("damaged", "Damaged", "int"), c("refundedNotReturned", "Refunded, not returned", "int"), c("value", "Stock value", "money")],
    rows: (l) => inventoryView(l).byVariant,
  },
  movements: {
    title: "Stock movements", totals: ["quantity"],
    columns: [c("date", "Date", "date"), c("type", "Type"), c("refLabel", "Reference"), c("sku", "SKU"), c("batchReference", "Batch"), c("dispatchReference", "Dispatch"), c("location", "Location"), c("quantity", "Change", "int"), c("note", "Note")],
    rows: (l, r) => inventoryView(l).movements.filter((m) => within(r, m.date)).map((m) => ({ ...m, type: words(m.type), location: m.location === "OWN" ? "My location" : "Amazon" })),
  },
  returns: {
    title: "Return report", totals: ["quantity", "refundUsed", "returnFees", "restockQuantity"],
    columns: [c("reference", "Return"), c("returnDate", "Date", "date"), c("amazonOrderId", "Order"), c("sku", "SKU"), c("quantity", "Qty", "int"), c("status", "Status"), c("receivedDate", "Arrived", "date"), c("condition", "Condition"), c("refundUsed", "Refund", "money"), c("returnFees", "Return fees", "money"), c("restockQuantity", "Back in stock", "int"), c("notes", "Notes")],
    rows: (l, r) => returnRows(l).filter((x) => within(r, x.returnDate)).map((x) => ({ ...x, status: words(x.status), condition: words(x.condition), refundUsed: ["REFUNDED", "REFUNDED_NOT_RETURNED"].includes(x.status) ? x.refundUsed : "0" })),
  },
  reimbursements: {
    title: "Reimbursement report", totals: ["claimAmount", "approvedAmount", "amountReceived"],
    columns: [c("reference", "Claim"), c("claimDate", "Date", "date"), c("amazonOrderId", "Order"), c("sku", "SKU"), c("reason", "Reason"), c("claimAmount", "Claimed", "money"), c("approvedAmount", "Approved", "money"), c("amountReceived", "Received", "money"), c("receivedDate", "Received on", "date"), c("status", "Status"), c("included", "In Amazon payment")],
    rows: (l, r) => reimbursementRows(l).filter((x) => within(r, x.claimDate)).map((x) => ({ ...x, status: words(x.status), included: x.includedInAmazonReceipt ? "Yes" : "No" })),
  },
  expenses: {
    title: "Expense report", totals: ["amountBeforeGst", "gst", "totalPaid"],
    columns: [c("date", "Date", "date"), c("category", "Category"), c("description", "Description"), c("related", "Related to"), c("amountBeforeGst", "Before GST", "money"), c("gst", "GST", "money"), c("totalPaid", "Total paid", "money"), c("paidBy", "Paid by"), c("counted", "In profit and loss")],
    rows: (l, r) => expenseRows(l).filter((x) => within(r, x.date)).map((x) => ({ ...x, related: x.amazonOrderId ?? x.batchReference ?? "", counted: x.alreadyCounted ? "No, counted elsewhere" : "Yes" })),
  },
  tax: {
    title: "Tax report", totals: ["taxableValue", "gstCollected", "gstPaid", "net"],
    columns: [c("date", "Date", "date"), c("type", "Type"), c("reference", "Reference"), c("sku", "SKU"), c("taxableValue", "Taxable value", "money"), c("gstCollected", "GST collected", "money"), c("gstPaid", "GST paid", "money"), c("taxPaidOverride", "Override", "money"), c("net", "Net tax", "money"), c("notes", "Notes")],
    rows: (l, r) => taxRows(l).filter((x) => within(r, x.date)),
  },
  pnl: {
    title: "Profit and loss", totals: ["grossBusiness", "netSales", "gst", "amazonFees", "productCost", "packagingCost", "miscCost", "amazonShipping", "returnLosses", "reimbursements", "otherExpenses", "stockLosses", "netProfit"],
    columns: [c("period", "Period from", "date"), c("grossBusiness", "Gross business", "money"), c("netSales", "Net sales", "money"), c("gst", "GST", "money"), c("amazonFees", "Amazon fees", "money"), c("estimatedFees", "Of which estimated", "money"), c("productCost", "Product cost", "money"), c("packagingCost", "Packaging", "money"), c("miscCost", "Misc", "money"), c("amazonShipping", "Amazon delivery", "money"), c("returnLosses", "Return losses", "money"), c("reimbursements", "Reimbursed", "money"), c("otherExpenses", "Expenses", "money"), c("stockLosses", "Stock losses", "money"), c("netProfit", "Net profit", "money"), c("cumulative", "Cumulative", "money")],
    rows: (l, r) => pnlView(l, r.group, r.from, r.to).periods,
  },
};

export function buildTable(id: string, l: Ledger, r: Range): Table {
  const def = REPORTS[id]!;
  const range = r.from || r.to ? `${r.from ?? "Start"} to ${r.to ?? "today"}` : "All dates";
  return { title: def.title, subtitle: `${l.w.settings.businessName} | ${id === "inventory" ? `As of ${l.now}` : range} | Amounts in ${l.w.settings.currency}`, columns: def.columns, rows: def.rows(l, r), totals: def.totals };
}

const cell = (v: any, kind: Kind): string => (v === null || v === undefined || v === "" ? "" : kind === "money" ? D(v).toFixed(2) : String(v));

/** Text that starts like a formula is quoted, so opening an export can never run it. */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function toCsv(t: Table): string {
  const q = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const line = (xs: string[]) => xs.map(q).join(",");
  return "\uFEFF" + [line(t.columns.map((x) => x.label)), ...t.rows.map((r) => line(t.columns.map((x) => (x.kind === "text" ? safe(cell(r[x.key], x.kind)) : cell(r[x.key], x.kind)))))].join("\r\n") + "\r\n";
}

export function addSheet(wb: ExcelJS.Workbook, name: string, t: Table) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = t.columns.map((x) => ({ header: x.label, key: x.key, width: Math.min(40, Math.max(x.label.length + 3, x.kind === "text" ? 16 : 13)), style: x.kind === "money" ? { numFmt: "#,##0.00" } : {} }));
  for (const r of t.rows)
    ws.addRow(Object.fromEntries(t.columns.map((x) => {
      const v = r[x.key];
      if (v === null || v === undefined || v === "") return [x.key, null];
      return [x.key, x.kind === "money" ? Number(D(v).toFixed(2)) : x.kind === "int" ? Number(v) : String(v)];
    })));
  ws.getRow(1).font = { bold: true };
  if (t.rows.length && t.totals.length) {
    const row = ws.addRow(Object.fromEntries(t.columns.map((x, i) => {
      if (!t.totals.includes(x.key)) return [x.key, i === 0 ? "Total" : null];
      const col = ws.getColumn(x.key).letter;
      return [x.key, { formula: `SUM(${col}2:${col}${t.rows.length + 1})`, result: Number(t.rows.reduce((a, r) => a.plus(D(r[x.key])), D(0)).toFixed(2)) }];
    })));
    row.font = { bold: true };
  }
}

export async function toXlsx(t: Table): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  addSheet(wb, t.title.slice(0, 31), t);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const pdfBuffer = (doc: PDFKit.PDFDocument) => new Promise<Buffer>((ok, fail) => {
  const parts: Buffer[] = [];
  doc.on("data", (b: Buffer) => parts.push(b)).on("end", () => ok(Buffer.concat(parts))).on("error", fail);
  doc.end();
});
const inr = (v: any) => Number(D(v).toFixed(2)).toLocaleString("en-IN", { minimumFractionDigits: 2 });
/** Built-in PDF fonts have no rupee sign, so amounts use "Rs". */
const pdfText = (s: string) => s.replace(/₹/g, "Rs ").replace(/−/g, "-").replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");

function drawTable(doc: PDFKit.PDFDocument, columns: Column[], rows: Record<string, any>[], totals: string[]) {
  const left = doc.page.margins.left, width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const show = (r: any, x: Column) => pdfText(x.kind === "money" ? (r[x.key] === null || r[x.key] === undefined || r[x.key] === "" ? "" : inr(r[x.key])) : cell(r[x.key], x.kind));
  const size = columns.length > 12 ? 6.5 : 8;
  doc.fontSize(size);
  const need = columns.map((x) => Math.min(130, Math.max(doc.widthOfString(x.label) * 0.7, 26, ...rows.slice(0, 200).map((r) => doc.widthOfString(show(r, x)))) + 10));
  const scale = width / need.reduce((a, b) => a + b, 0);
  const w = need.map((n) => n * scale);
  const drawRow = (texts: string[], bold: boolean, rule: string) => {
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(size);
    const h = Math.max(...texts.map((t, i) => doc.heightOfString(t || " ", { width: w[i]! - 8 }))) + 7;
    if (doc.y + h > bottom()) { doc.addPage(); if (!bold) { drawRow(columns.map((x) => x.label), true, "#444444"); doc.font("Helvetica"); } }
    const y = doc.y;
    let x = left;
    texts.forEach((t, i) => { doc.fillColor("#222222").text(t, x + 4, y + 4, { width: w[i]! - 8, align: columns[i]!.kind === "money" || columns[i]!.kind === "int" ? "right" : "left" }); x += w[i]!; });
    doc.moveTo(left, y + h).lineTo(left + width, y + h).lineWidth(0.5).strokeColor(rule).stroke();
    doc.y = y + h;
    doc.x = left;
  };
  drawRow(columns.map((x) => x.label), true, "#444444");
  for (const r of rows) drawRow(columns.map((x) => show(r, x)), false, "#DDDDDD");
  if (rows.length && totals.length) {
    const t = Object.fromEntries(totals.map((k) => [k, rows.reduce((a, r) => a.plus(D(r[k])), D(0)).toString()]));
    drawRow(columns.map((x, i) => (totals.includes(x.key) ? show(t, x) : i === 0 ? "Total" : "")), true, "#444444");
  }
  if (!rows.length) doc.font("Helvetica").fontSize(9).fillColor("#666666").text("No records in this period.", left, doc.y + 8);
}

export async function toPdf(id: string, t: Table): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 32, info: { Title: t.title } });
  doc.font("Helvetica-Bold").fontSize(15).fillColor("#111111").text(t.title);
  doc.font("Helvetica").fontSize(9).fillColor("#666666").text(pdfText(t.subtitle)).moveDown(0.8);
  const keep = REPORTS[id]!.pdf;
  drawTable(doc, keep ? t.columns.filter((x) => keep.includes(x.key)) : t.columns, t.rows, t.totals);
  return pdfBuffer(doc);
}

/** One-page summary to share with the seller-account holder. */
export async function uncleStatement(l: Ledger): Promise<Buffer> {
  const { position: p, settlements, payments, unsettledOrders } = settlementView(l);
  const { businessName, uncleName } = l.w.settings;
  const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: "Settlement statement" } });
  doc.font("Helvetica-Bold").fontSize(17).fillColor("#111111").text("Settlement statement");
  doc.font("Helvetica").fontSize(10).fillColor("#666666").text(pdfText(`${businessName}, prepared for ${uncleName} on ${l.now}`)).moveDown(1.2);
  const line = (label: string, v: any, bold = false) => {
    const y = doc.y;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(bold ? 13 : 10.5).fillColor("#222222").text(label, 40, y).text(`Rs ${inr(v)}`, 300, y, { width: 255, align: "right" });
    doc.y = y + (bold ? 22 : 17);
  };
  line("Amazon paid into the seller account", p.amazonReceived);
  line("Due to me after delivery and GST", p.due);
  line("Already paid to me", p.paid);
  doc.moveTo(40, doc.y).lineTo(555, doc.y).lineWidth(0.7).strokeColor("#444444").stroke();
  doc.y += 6;
  line(p.owed.isNegative() ? "Paid in advance" : "Balance to pay", p.owed.abs(), true);
  const section = (title: string) => { doc.moveDown(1); doc.font("Helvetica-Bold").fontSize(11).fillColor("#111111").text(title, 40, doc.y); doc.moveDown(0.4); };
  section("Open settlements");
  const open = settlements.filter((s) => !s.remaining.isZero() && s.state !== "AWAITING_AMAZON").map((s) => ({ ...s, covers: s.kind === "PERIOD" ? `${s.periodStart} to ${s.periodEnd}` : s.orders.map((o) => o.amazonOrderId).join(", ") }));
  drawTable(doc, [c("reference", "Settlement"), c("date", "Date", "date"), c("covers", "Covers"), c("due", "Due", "money"), c("paid", "Paid", "money"), c("remaining", "Balance", "money")], open, ["due", "paid", "remaining"]);
  const loose = unsettledOrders.filter((o) => o.amazonAmountReceived !== null);
  if (loose.length) { section("Orders Amazon has paid that are not in a settlement yet"); drawTable(doc, [c("orderDate", "Date", "date"), c("amazonOrderId", "Order"), c("amazonAmountReceived", "Amazon paid", "money"), c("due", "Due", "money")], loose, ["amazonAmountReceived", "due"]); }
  if (p.unallocated.gt(0)) { doc.moveDown(0.6); doc.font("Helvetica").fontSize(9.5).fillColor("#444444").text(`Rs ${inr(p.unallocated)} of the payments received is not matched to a settlement. It is already taken off the balance to pay.`, 40, doc.y, { width: 515 }); }
  section("Recent payments");
  drawTable(doc, [c("reference", "Payment"), c("date", "Date", "date"), c("method", "Method"), c("amount", "Amount", "money")], payments.slice(0, 12), ["amount"]);
  return pdfBuffer(doc);
}
