import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { z } from "zod";
import { loadWorld } from "../db/repo.js";
import { D } from "../domain/money.js";
import type { World } from "../domain/types.js";
import { AppError, badRequest } from "../lib/errors.js";
import { transaction } from "../db/connection.js";
import type { Actor } from "./common.js";
import { createVariant, saveProduct, variantInput } from "./catalogue.js";
import { expenseInput, saveExpense, expenseWarnings } from "./finance.js";
import { orderInput, saveOrder, setOrderAmounts } from "./sales.js";
import { moneyOrNull, signedMoneyOrNull } from "../lib/validation.js";

type Row = Record<string, string>;
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "");

export async function readTable(name: string, buf: Buffer): Promise<Row[]> {
  let grid: string[][];
  if (/\.xlsx$/i.test(name)) {
    const wb = new ExcelJS.Workbook();
    try { await wb.xlsx.load(buf as any); } catch { throw badRequest("This Excel file could not be opened."); }
    grid = [];
    wb.worksheets[0]?.eachRow((r) => {
      const out: string[] = [];
      r.eachCell({ includeEmpty: true }, (cell, i) => {
        const v: any = cell.value;
        const raw = v && typeof v === "object" && "result" in v ? v.result : v;
        out[i - 1] = raw instanceof Date ? raw.toISOString().slice(0, 10) : raw === null || raw === undefined ? "" : cell.text !== undefined && typeof raw !== "number" ? String(cell.text) : String(raw);
      });
      grid.push(Array.from(out, (x) => x ?? ""));
    });
  } else {
    const text = buf.toString("utf8");
    const first = text.split(/\r?\n/, 1)[0] ?? "";
    try { grid = parse(text, { bom: true, delimiter: first.includes("\t") ? "\t" : ",", relax_column_count: true, skip_empty_lines: true, trim: true, relax_quotes: true }); }
    catch { throw badRequest("This file could not be read. Save it as CSV or Excel (.xlsx) and try again."); }
  }
  const [head, ...rows] = grid;
  if (!head || !rows.length) throw badRequest("The file has no rows below the header.");
  if (rows.length > 5000) throw badRequest("Import at most 5,000 rows at a time.");
  const keys = head.map(norm);
  return rows.filter((r) => r.some((x) => x !== "")).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ""])));
}

const pick = (r: Row, ...names: string[]) => { for (const n of names) if (r[n] !== undefined && r[n] !== "") return r[n]!; return ""; };

/** Accepts 2026-12-23, 23/12/2026, 23-12-2026 and ISO timestamps. Day comes first, as written in India. */
export function readDate(s: string): string {
  const iso = /^(\d{4}-\d{2}-\d{2})(T.*)?$/.exec(s.trim());
  if (iso) {
    // Timestamps with a time zone are converted to the Indian calendar day.
    return iso[2] && /(Z|[+-]\d{2}:?\d{2})$/.test(s.trim()) ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(s)) : iso[1]!;
  }
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s.trim());
  return dmy ? `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}` : s.trim();
}

const STATUS: [RegExp, "CANCELLED" | "DELIVERED" | "IN_TRANSIT"][] = [[/cancel/i, "CANCELLED"], [/deliver/i, "DELIVERED"], [/ship|transit/i, "IN_TRANSIT"]];

interface Entry { key: string; summary: string; rows: number[]; error: string | null; run: (a: Actor) => Promise<unknown> }

const problem = (e: unknown) => (e instanceof AppError ? e.message : e instanceof z.ZodError ? e.issues.map((i) => i.message).join(". ") : "This row could not be saved.");
const group = (rows: Row[], key: (r: Row) => string) => {
  const m = new Map<string, { r: Row; n: number }[]>();
  rows.forEach((r, i) => { const k = key(r); m.set(k, [...(m.get(k) ?? []), { r, n: i + 2 }]); });
  return m;
};

function prepareOrders(rows: Row[], w: World): Entry[] {
  return [...group(rows, (r) => pick(r, "amazonorderid", "orderid"))].map(([id, xs]): Entry => {
    const r = xs[0]!.r;
    const base = { key: id || "(blank)", rows: xs.map((x) => x.n), summary: "", run: async () => undefined as unknown };
    try {
      if (!id) throw badRequest("Order ID is missing.");
      if (w.orders.some((o) => o.amazonOrderId === id)) throw badRequest("Already in the app, so it will be skipped.");
      const items = xs.filter((x) => Number(pick(x.r, "quantity", "qty", "quantitypurchased") || "1") > 0).map(({ r: x }) => {
        const sku = pick(x, "sku").toUpperCase();
        const v = w.variants.find((a) => a.sku === sku);
        if (!v) throw badRequest(`SKU "${sku}" does not exist. Add it under Products first.`);
        const quantity = pick(x, "quantity", "qty", "quantitypurchased") || "1";
        // Amazon's order report gives the price for the whole line, the template gives it per unit.
        const linePrice = pick(x, "itemprice");
        const unitPrice = pick(x, "unitsellingprice", "unitprice", "sellingprice") || (linePrice ? D(linePrice.replace(/,/g, "")).div(Number(quantity)).toFixed(2) : v.sellingPrice);
        return { id: null, variantId: v.id, quantity, unitPrice, gstRate: null, actualFee: pick(x, "actualfee", "actualamazonfees"), packagingCost: pick(x, "packagingcost"), miscCost: pick(x, "misccost") };
      });
      const raw = pick(r, "orderstatus", "status");
      const deliveryDate = readDate(pick(r, "deliverydate"));
      let status = STATUS.find(([re]) => re.test(raw))?.[1] ?? "ORDERED";
      if (status === "DELIVERED" && !deliveryDate) status = "IN_TRANSIT";
      const input = orderInput.parse({
        amazonOrderId: id, orderDate: readDate(pick(r, "orderdate", "purchasedate")), customerName: pick(r, "customername", "recipientname", "buyername"), paymentMode: pick(r, "paymentmode", "paymentmethod"),
        address: pick(r, "address", "fulladdress") || [pick(r, "shipaddress1"), pick(r, "shipaddress2"), pick(r, "shipcity")].filter(Boolean).join(", "), pincode: pick(r, "pincode", "shippostalcode"), state: pick(r, "state", "shipstate"),
        status, shipFrom: /merchant|own|self/i.test(pick(r, "shipfrom", "fulfillmentchannel")) ? "OWN" : "AMAZON", deliveryDate, returnWindowEndOverride: null, notes: pick(r, "notes"),
        amazonAmountReceived: pick(r, "amazonamountreceived"), amazonShippingCost: pick(r, "amazonshippingcost"), shippingAlreadyDeducted: w.settings.shippingAlreadyDeductedDefault, taxPaidOverride: pick(r, "taxpaidoverride"), items,
      });
      return { ...base, error: null, summary: `${input.orderDate}, ${input.items.map((i) => `${i.quantity} × ${w.variants.find((v) => v.id === i.variantId)?.sku}`).join(", ")}`, run: (a) => saveOrder(a, null, input) };
    } catch (e) { return { ...base, error: problem(e) }; }
  });
}

function prepareAmounts(rows: Row[], w: World): Entry[] {
  return [...group(rows, (r) => pick(r, "amazonorderid", "orderid"))].map(([id, xs]): Entry => {
    const base = { key: id || "(blank)", rows: xs.map((x) => x.n), summary: "", run: async () => undefined as unknown };
    try {
      if (!w.orders.some((o) => o.amazonOrderId === id)) throw badRequest("This order is not in the app.");
      const one = (...n: string[]) => xs.map((x) => pick(x.r, ...n)).find((v) => v !== "") ?? "";
      const received = signedMoneyOrNull.parse(one("amazonamountreceived", "amountreceived"));
      const ship = moneyOrNull.parse(one("amazonshippingcost", "shippingcost"));
      const tax = moneyOrNull.parse(one("taxpaidoverride"));
      const fees = xs.map((x) => ({ sku: pick(x.r, "sku"), actualFee: moneyOrNull.parse(pick(x.r, "actualfee", "actualamazonfees")) })).filter((f): f is { sku: string; actualFee: string } => f.actualFee !== null);
      const patch = { ...(received !== null && { amazonAmountReceived: received }), ...(ship !== null && { amazonShippingCost: ship }), ...(tax !== null && { taxPaidOverride: tax }), fees };
      if (Object.keys(patch).length === 1 && !fees.length) throw badRequest("No amounts were filled in.");
      return { ...base, error: null, summary: [received !== null && `received ₹${received}`, ship !== null && `delivery ₹${ship}`, tax !== null && `tax ₹${tax}`, fees.length && `${fees.length} actual fee${fees.length > 1 ? "s" : ""}`].filter(Boolean).join(", "), run: (a) => setOrderAmounts(a, id, patch) };
    } catch (e) { return { ...base, error: problem(e) }; }
  });
}

function prepareExpenses(rows: Row[], w: World): Entry[] {
  return rows.map((r, i): Entry => {
    const base = { key: pick(r, "description") || `Row ${i + 2}`, rows: [i + 2], summary: "", run: async () => undefined as unknown };
    try {
      const find = <T,>(value: string, hit: T | undefined, what: string) => { if (value && !hit) throw badRequest(`${what} "${value}" was not found.`); return hit; };
      const oid = pick(r, "relatedorder", "amazonorderid", "orderid"), bid = pick(r, "relatedbatch", "batch").toUpperCase();
      const input = expenseInput.parse({ date: readDate(pick(r, "date")), category: pick(r, "category") || "Other", description: pick(r, "description"), orderId: find(oid, w.orders.find((o) => o.amazonOrderId === oid), "Order")?.id ?? null, batchId: find(bid, w.batches.find((b) => b.reference === bid), "Batch")?.id ?? null, amountBeforeGst: pick(r, "amountbeforegst", "amount"), gst: pick(r, "gst"), paidBy: pick(r, "paidby"), notes: pick(r, "notes") });
      const warn = expenseWarnings(w, null, input);
      if (warn.length) throw badRequest(`${warn.join(" ")} Add it by hand if it is separate.`);
      return { ...base, error: null, summary: `${input.date}, ${input.category}, ₹${input.totalPaid}`, run: (a) => saveExpense(a, null, input) };
    } catch (e) { return { ...base, error: problem(e) }; }
  });
}

function prepareProducts(rows: Row[], w: World): Entry[] {
  return rows.map((r, i): Entry => {
    const base = { key: pick(r, "sku") || `Row ${i + 2}`, rows: [i + 2], summary: "", run: async () => undefined as unknown };
    try {
      const product = pick(r, "product", "productname");
      if (!product) throw badRequest("Product name is missing.");
      const v = variantInput.parse({ name: pick(r, "variant", "variantname"), sku: pick(r, "sku"), sellingPrice: pick(r, "sellingprice"), feePercent: pick(r, "feepercent") || w.settings.defaultFeePercent, feeFixed: pick(r, "feefixed") || w.settings.defaultFeeFixed, gstRate: pick(r, "gstrate") || w.settings.defaultGstRate, packagingCost: pick(r, "packagingcost"), plannedQty: pick(r, "plannedqty") || 0, reorderLevel: pick(r, "reorderlevel") || 0 });
      if (w.variants.some((x) => x.sku === v.sku)) throw badRequest("This SKU already exists, so it will be skipped.");
      return { ...base, error: null, summary: `${product}, ${v.name}`, run: async (a) => {
        const now = await loadWorld();
        const p = now.products.find((x) => x.name.toLowerCase() === product.toLowerCase()) ?? (await saveProduct(a, null, { name: product, description: null }));
        return transaction((tx) => createVariant(tx, a, p.id, v));
      } };
    } catch (e) { return { ...base, error: problem(e) }; }
  });
}

export const IMPORTS = {
  orders: { prepare: prepareOrders, template: ["Amazon Order ID", "Order Date", "Customer Name", "Payment Mode", "Address", "Pincode", "State", "Order Status", "Delivery Date", "SKU", "Quantity", "Unit Selling Price", "Actual Fee", "Packaging Cost", "Misc Cost", "Amazon Amount Received", "Amazon Shipping Cost", "Tax Paid Override", "Notes"] },
  amounts: { prepare: prepareAmounts, template: ["Amazon Order ID", "SKU", "Actual Fee", "Amazon Amount Received", "Amazon Shipping Cost", "Tax Paid Override"] },
  expenses: { prepare: prepareExpenses, template: ["Date", "Category", "Description", "Amount Before GST", "GST", "Paid By", "Related Order", "Related Batch", "Notes"] },
  products: { prepare: prepareProducts, template: ["Product", "Variant", "SKU", "Selling Price", "Fee Percent", "Fee Fixed", "GST Rate", "Packaging Cost", "Planned Qty", "Reorder Level"] },
};
export type ImportKind = keyof typeof IMPORTS;

export async function runImport(actor: Actor, kind: ImportKind, name: string, buf: Buffer, commit: boolean) {
  const entries = IMPORTS[kind].prepare(await readTable(name, buf), await loadWorld());
  let saved = 0;
  const results = [];
  for (const e of entries) {
    let error = e.error;
    if (!error && commit) { try { await e.run(actor); saved++; } catch (x) { error = problem(x); } }
    results.push({ key: e.key, rows: e.rows, summary: e.summary, error });
  }
  return { total: entries.length, ready: results.filter((r) => !r.error).length, failed: results.filter((r) => r.error).length, saved, results };
}
