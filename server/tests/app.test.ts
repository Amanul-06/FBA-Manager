/** Whole-app checks over HTTP: login, roles, sample data, exports, imports, backup and restore. */
import { gzipSync } from "node:zlib";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { User } from "../src/db/models.js";
import { REPORTS } from "../src/services/reports.js";
import { close, open, wipe } from "./helpers.js";

let server: Server, base: string, cookie = "";
const call = async (path: string, o: { method?: string; body?: unknown; form?: FormData; as?: string } = {}) =>
  fetch(base + path, { method: o.method ?? (o.body || o.form ? "POST" : "GET"), headers: { cookie: o.as ?? cookie, ...(o.body ? { "content-type": "application/json" } : {}) }, body: o.form ?? (o.body ? JSON.stringify(o.body) : undefined) });
const file = (name: string, text: string, extra: Record<string, string> = {}) => { const f = new FormData(); f.set("file", new Blob([text]), name); for (const [k, v] of Object.entries(extra)) f.set(k, v); return f; };

beforeAll(async () => {
  await open();
  await wipe();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  process.env.SETUP_CODE = "only-the-owner-knows";
  const owner = { name: "Owner", email: "Owner@Example.com", password: "a-long-password", demo: true };
  expect(await (await call("/auth/status")).json()).toEqual({ needsSetup: true, needsCode: true });
  expect((await call("/auth/setup", { body: owner })).status).toBe(403);
  expect((await call("/auth/setup", { body: { ...owner, code: "a guess" } })).status).toBe(403);
  const r = await call("/auth/setup", { body: { ...owner, code: "only-the-owner-knows" } });
  expect(r.status).toBe(201);
  cookie = r.headers.get("set-cookie")!.split(";")[0]!;
}, 120_000);
afterAll(async () => { server?.close(); await close(); });

describe("access", () => {
  it("blocks visitors, closes setup, and rejects a wrong password", async () => {
    expect((await call("/orders", { as: "" })).status).toBe(401);
    expect((await call("/auth/setup", { body: { name: "X", email: "x@example.com", password: "a-long-password", code: "only-the-owner-knows" } })).status).toBe(409);
    expect((await call("/auth/login", { body: { email: "owner@example.com", password: "nope" } })).status).toBe(401);
    expect((await call("/auth/login", { body: { email: "owner@example.com", password: "a-long-password" } })).status).toBe(200);
  });
  it("lets viewers read but not write", async () => {
    await User.updateOne({}, { role: "VIEWER" });
    expect((await call("/orders")).status).toBe(200);
    expect((await call("/products", { body: { name: "X" } })).status).toBe(403);
    expect((await call("/backup")).status).toBe(403);
    await User.updateOne({}, { role: "OWNER" });
  });
});

describe("data", () => {
  it("serves every screen and every export format", async () => {
    for (const p of ["/dashboard", "/products", "/purchases", "/dispatches", "/inventory", "/orders", "/returns", "/numbers", "/reimbursements", "/settlements", "/expenses", "/tax", "/pnl?group=week", "/activity", "/search?q=air", "/settings"])
      expect((await call(p)).status, p).toBe(200);
    for (const id of Object.keys(REPORTS)) for (const f of ["json", "csv", "xlsx", "pdf"]) {
      const r = await call(`/reports/${id}?format=${f}`);
      expect(r.status, `${id}.${f}`).toBe(200);
      const b = Buffer.from(await r.arrayBuffer());
      if (f === "pdf") expect(b.subarray(0, 5).toString()).toBe("%PDF-");
      if (f === "xlsx") expect(b.subarray(0, 2).toString()).toBe("PK");
    }
    expect((await call("/statement.pdf")).status).toBe(200);
    expect((await call("/export-all.xlsx")).status).toBe(200);
  });
  it("dashboard, P&L and stock agree with each other", async () => {
    const d: any = await (await call("/dashboard")).json();
    const p: any = await (await call("/pnl")).json();
    expect(d.totals.netProfit).toBe(p.totals.netProfit);
    expect(d.cumulative).toBe(p.closing);
    const inv: any = await (await call("/inventory")).json();
    for (const x of inv.byVariant) {
      const adjusted = inv.adjustments.filter((a: any) => a.sku === x.sku).reduce((n: number, a: any) => n + a.quantity, 0);
      const back = inv.movements.filter((m: any) => m.sku === x.sku && m.type.startsWith("RETURN")).reduce((n: number, m: any) => n + m.quantity, 0);
      expect(x.own + x.amazon, x.sku).toBe(x.purchased - x.sold + back - x.lostInTransit - adjusted);
    }
  });
  it("explains invalid input", async () => {
    const r = await call("/expenses", { body: { date: "2026-13-01", category: "Other", description: "x", amountBeforeGst: "abc" } });
    expect(r.status).toBe(400);
    expect(Object.keys(((await r.json()) as any).error.fields)).toEqual(expect.arrayContaining(["date", "amountBeforeGst"]));
  });
});

describe("imports", () => {
  it("previews without saving, then saves only the good rows", async () => {
    const csv = "Amazon Order ID,Order Date,SKU,Quantity,Unit Selling Price\nIMP-1,23/06/2026,PRO-13,1,1999\nIMP-1,23/06/2026,AIR-13,1,1899\nIMP-2,2026-06-24,NOPE,1,10\n";
    const before = ((await (await call("/orders")).json()) as any[]).length;
    const preview: any = await (await call("/import/orders", { form: file("o.csv", csv) })).json();
    expect([preview.ready, preview.failed, preview.saved]).toEqual([1, 1, 0]);
    expect(((await (await call("/orders")).json()) as any[]).length).toBe(before);
    const done: any = await (await call("/import/orders?commit=true", { form: file("o.csv", csv) })).json();
    expect([done.saved, done.failed]).toEqual([1, 1]);
    const o = ((await (await call("/orders")).json()) as any[]).find((x) => x.amazonOrderId === "IMP-1");
    expect([o.orderDate, o.items.length, o.totalBusiness]).toEqual(["2026-06-23", 2, "3898.00"]);
    const amounts = "Amazon Order ID,SKU,Actual Fee,Amazon Amount Received\nIMP-1,PRO-13,300,3000\nIMP-1,AIR-13,280,\n";
    expect(((await (await call("/import/amounts?commit=true", { form: file("a.csv", amounts) })).json()) as any).saved).toBe(1);
    const after: any = await (await call(`/orders/${o.id}`)).json();
    expect([after.feesUsed, after.feesAreEstimated, after.amazonAmountReceived]).toEqual(["580.00", false, "3000.00"]);
  });
});

describe("backup", () => {
  it("restores exactly what was saved, and clearing keeps a way back", async () => {
    const text = await (await call("/backup")).text();
    expect(text).not.toContain("passwordHash");
    const pnl = await (await call("/pnl")).text();
    const inv = await (await call("/inventory")).text();
    expect((await call("/clear", { body: { confirm: "no" } })).status).toBe(400);
    expect((await call("/clear", { body: { confirm: "DELETE" } })).status).toBe(204);
    expect(await (await call("/orders")).json()).toEqual([]);
    expect((await call("/backup/restore", { form: file("x.json", "{}", { confirm: "RESTORE" }) })).status).toBe(400);
    expect((await call("/backup/restore", { form: file("b.json", text, { confirm: "RESTORE" }) })).status).toBe(204);
    const packed = new FormData(); packed.set("confirm", "RESTORE"); packed.set("file", new Blob([gzipSync(text)]), "b.json");
    expect((await call("/backup/restore", { form: packed })).status).toBe(204);
    expect(await (await call("/pnl")).text()).toBe(pnl);
    expect(JSON.parse(await (await call("/inventory")).text()).byVariant).toEqual(JSON.parse(inv).byVariant);
    const snaps: any[] = (await (await call("/snapshots")).json()) as any[];
    expect(snaps.some((s) => s.reason === "Before clearing all data")).toBe(true);
  });
});
