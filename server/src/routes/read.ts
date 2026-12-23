import { Router, type Request } from "express";
import { z } from "zod";
import { Activity } from "../db/models.js";
import { getSettings, plain } from "../db/repo.js";
import { notFound } from "../lib/errors.js";
import { dayOrNull, idOrNull } from "../lib/validation.js";
import { buildTable, REPORTS, toCsv, toPdf, toXlsx, uncleStatement } from "../services/reports.js";
import * as V from "../services/views.js";

export const readRoutes = Router();
const r = readRoutes;
const range = z.object({ from: dayOrNull, to: dayOrNull, group: z.enum(["day", "week", "month"]).default("month") });
const send = (path: string, view: (l: Awaited<ReturnType<typeof V.loadLedger>>, req: Request) => unknown) =>
  r.get(path, async (req, res) => { res.json(V.fixed(await view(await V.loadLedger(), req))); });

r.get("/settings", async (_req, res) => { res.json(await getSettings()); });
send("/dashboard", (l, req) => V.dashboardView(l, z.object({ from: dayOrNull, to: dayOrNull, variantId: idOrNull, batchId: idOrNull, status: idOrNull }).parse(req.query)));
send("/products", V.productRows);
send("/purchases", V.purchaseRows);
send("/dispatches", V.dispatchRows);
send("/inventory", V.inventoryView);
send("/orders", V.orderRows);
send("/orders/:id", (l, req) => V.orderRows(l).find((o) => o.id === req.params.id) ?? (() => { throw notFound("Order"); })());
send("/returns", V.returnRows);
send("/numbers", V.numberRows);
send("/reimbursements", V.reimbursementRows);
send("/settlements", V.settlementView);
send("/expenses", V.expenseRows);
send("/tax", V.taxRows);
send("/search", (l, req) => (String(req.query.q ?? "").trim() ? V.searchAll(l, String(req.query.q)) : []));
send("/pnl", (l, req) => { const q = range.parse(req.query); return V.pnlView(l, q.group, q.from, q.to); });

r.get("/activity", async (req, res) => {
  const q = z.object({ page: z.coerce.number().int().min(1).default(1), type: idOrNull, q: idOrNull }).parse(req.query);
  const filter: Record<string, unknown> = {};
  if (q.type) filter.entityType = q.type;
  if (q.q) filter.summary = { $regex: q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const size = 50;
  const [rows, total] = await Promise.all([Activity.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * size).limit(size).lean(), Activity.countDocuments(filter)]);
  res.json({ rows: plain(rows), total, size });
});

r.get("/statement.pdf", async (_req, res) => {
  res.type("application/pdf").attachment("settlement-statement.pdf").send(await uncleStatement(await V.loadLedger()));
});
r.get("/reports/:id", async (req, res) => {
  const id = req.params.id;
  if (!Object.hasOwn(REPORTS, id)) throw notFound("Report");
  const q = range.extend({ format: z.enum(["json", "csv", "xlsx", "pdf"]).default("json") }).parse(req.query);
  const l = await V.loadLedger();
  const t = buildTable(id, l, q);
  const file = `${id}-${q.from ?? "start"}-to-${q.to ?? l.now}.${q.format}`;
  if (q.format === "csv") res.type("text/csv").attachment(file).send(toCsv(t));
  else if (q.format === "xlsx") res.attachment(file).send(await toXlsx(t));
  else if (q.format === "pdf") res.type("application/pdf").attachment(file).send(await toPdf(id, t));
  else res.json(V.fixed({ ...t, rows: t.rows.map((x) => Object.fromEntries(t.columns.map((c) => [c.key, x[c.key] ?? null]))) }));
});
