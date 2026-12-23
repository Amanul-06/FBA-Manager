import ExcelJS from "exceljs";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { requireOwner } from "../lib/auth.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import * as B from "../services/backup.js";
import { loadDemoData } from "../services/demo.js";
import { IMPORTS, runImport, type ImportKind } from "../services/imports.js";
import { addSheet, buildTable, REPORTS } from "../services/reports.js";
import { loadLedger } from "../services/views.js";

export const adminRoutes = Router();
const r = adminRoutes;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024, files: 1 } });
const kind = (s: unknown): ImportKind => { if (typeof s !== "string" || !Object.hasOwn(IMPORTS, s)) throw notFound("Import type"); return s as ImportKind; };
const stamp = () => new Date().toISOString().slice(0, 10);

r.get("/import/:kind/template.csv", (req, res) => {
  const k = kind(req.params.kind);
  res.type("text/csv").attachment(`${k}-template.csv`).send(`\uFEFF${IMPORTS[k].template.join(",")}\r\n`);
});
/** ?commit=true saves the good rows. Without it, the file is only checked. */
r.post("/import/:kind", upload.single("file"), async (req, res) => {
  if (!req.file) throw badRequest("Choose a file first.");
  const commit = req.query.commit === "true";
  if (commit) await B.takeSnapshot(`Before importing ${kind(req.params.kind)}`);
  res.json(await runImport(req.user!, kind(req.params.kind), req.file.originalname, req.file.buffer, commit));
});

r.use(["/backup", "/snapshots", "/clear", "/demo", "/export-all.xlsx"], requireOwner);
r.get("/backup", async (_req, res) => { res.type("application/json").attachment(`fba-backup-${stamp()}.json`).send(JSON.stringify(await B.buildBackup())); });
r.get("/export-all.xlsx", async (_req, res) => {
  const l = await loadLedger();
  const wb = new ExcelJS.Workbook();
  for (const [id, def] of Object.entries(REPORTS)) addSheet(wb, def.title.slice(0, 31), buildTable(id, l, { from: null, to: null, group: "month" }));
  res.attachment(`fba-all-data-${stamp()}.xlsx`).send(Buffer.from(await wb.xlsx.writeBuffer()));
});
r.post("/backup/restore", upload.single("file"), async (req, res) => {
  if (!req.file) throw badRequest("Choose a backup file first.");
  if (req.body?.confirm !== "RESTORE") throw badRequest("Type RESTORE to confirm.");
  await B.restore(req.user!, B.parseBackup(req.file.buffer.toString("utf8")), req.file.originalname);
  res.status(204).end();
});
r.get("/snapshots", async (_req, res) => { res.json(await B.listSnapshots()); });
r.post("/snapshots", async (_req, res) => { res.status(201).json(await B.takeSnapshot("Saved by hand")); });
r.post("/snapshots/:id/restore", async (req, res) => {
  z.object({ confirm: z.literal("RESTORE", { error: "Type RESTORE to confirm." }) }).parse(req.body);
  const b = await B.readSnapshot(String(req.params.id));
  await B.restore(req.user!, b, `snapshot of ${b.createdAt.slice(0, 16).replace("T", " ")} UTC`);
  res.status(204).end();
});
r.post("/clear", async (req, res) => {
  z.object({ confirm: z.literal("DELETE", { error: "Type DELETE to confirm." }) }).parse(req.body);
  await B.clearAll(req.user!);
  res.status(204).end();
});
r.post("/demo", async (req, res) => {
  if (!(await B.isEmpty())) throw conflict("Sample data can only be added when there is no other data.");
  await loadDemoData(req.user!);
  res.status(204).end();
});
