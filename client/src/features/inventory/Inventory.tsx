import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Money, Mono, PageHead, Ready, Select } from "@/components/ui/basics";
import { Tabs } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date, int, plural } from "@/lib/format";
import { labelOf } from "@/lib/labels";
import type { Adjustment, Movement, StockLayer, StockRow } from "@/lib/types";
import type { Inventory as Data } from "@/lib/types";

const count = (key: keyof StockRow, head: string): Col<StockRow> => ({ key, head, right: true, sort: (r) => r[key] as number, cell: (r) => (r[key] ? int(r[key] as number) : <span className="text-soft">0</span>) });
const COUNTS: Col<StockRow>[] = [count("purchased", "Purchased"), count("own", "My location"), count("dispatched", "Dispatched"), count("amazon", "At Amazon"), count("sold", "Sold"), count("returned", "Returned"), count("damaged", "Damaged"), count("refundedNotReturned", "Refunded, not returned")];
const TYPES: Record<string, string> = { PURCHASE_RECEIPT: "Purchase arrived", DISPATCH_OUT: "Sent to Amazon", DISPATCH_IN: "Added at Amazon", DISPATCH_SHORTAGE: "Missing at Amazon", SALE: "Sold", SALE_REVERSAL: "Sale undone", RETURN_RESTOCK: "Return restocked", RETURN_RESTOCK_REVERSAL: "Restock undone", ADJUSTMENT: "Adjustment" };

export function Inventory() {
  const q = useData<Data>("/inventory");
  const [tab, setTab] = useState("stock");
  const [type, setType] = useState("");
  const open = useComposer();
  const edit = useCanEdit();
  const s = useSettings();
  const total = (rows: StockRow[], lead: number, days: boolean) => <tr>{Array.from({ length: lead }, (_, i) => <td key={i} className="px-3 py-2.5 first:pl-4">{i === 0 ? "Total" : ""}</td>)}{COUNTS.map((c) => <td key={c.key} className="num px-3 py-2.5 text-right">{int(rows.reduce((n, r) => n + (r[c.key as keyof StockRow] as number), 0))}</td>)}{days && <td />}<td className="px-3 py-2.5 pr-4 text-right"><Money value={rows.reduce((n, r) => n + Number(r.value), 0)} /></td></tr>;
  const value: Col<StockRow> = { key: "value", head: "Value at cost", right: true, sort: (r) => Number(r.value), cell: (r) => <Money value={r.value} /> };
  const byVariant: Col<StockRow>[] = [
    { key: "sku", head: "SKU", sort: (r) => r.sku, cell: (r) => <><Mono>{r.sku}</Mono>{r.low && <Badge tone={r.available <= 0 ? "bad" : "warn"} className="ml-2">{r.available <= 0 ? "Out of stock" : "Low"}</Badge>}<span className="block whitespace-nowrap text-soft">{r.name}{r.incoming > 0 && `, ${r.incoming} on the way`}{r.inspecting > 0 && `, ${r.inspecting} to inspect`}</span></> },
    ...COUNTS, { key: "days", head: "Lasts", right: true, sort: (r) => r.daysLeft ?? null, cell: (r) => (r.daysLeft === null || r.daysLeft === undefined ? <span className="text-soft">–</span> : plural(r.daysLeft, "day")) }, value];
  const byBatch: Col<StockRow>[] = [{ key: "ref", head: "Batch", sort: (r) => r.reference ?? "", cell: (r) => <><Mono>{r.reference}</Mono><span className="block text-soft">{date(r.purchaseDate)}</span></> }, { key: "sku", head: "SKU", sort: (r) => r.sku, cell: (r) => <Mono>{r.sku}</Mono> }, ...COUNTS, value];
  const layers: Col<StockLayer & { id: string }>[] = [
    { key: "where", head: "Where", sort: (l) => l.location, cell: (l) => labelOf(l.location, s) }, { key: "sku", head: "SKU", sort: (l) => l.sku, cell: (l) => <Mono>{l.sku}</Mono> }, { key: "batch", head: "Batch", sort: (l) => l.batchReference, cell: (l) => l.batchReference }, { key: "dispatch", head: "Dispatch", sort: (l) => l.dispatchReference, cell: (l) => l.dispatchReference ?? "–" },
    { key: "qty", head: "Units", right: true, sort: (l) => l.quantity, cell: (l) => (l.quantity < 0 ? <Badge tone="bad">{l.quantity}</Badge> : int(l.quantity)) }, { key: "cost", head: "Cost per unit", right: true, sort: (l) => Number(l.unitCost), cell: (l) => <Money value={l.unitCost} /> }, { key: "value", head: "Value", right: true, sort: (l) => Number(l.unitCost) * l.quantity, cell: (l) => <Money value={Number(l.unitCost) * l.quantity} /> },
    { key: "act", head: <span className="sr-only">Actions</span>, right: true, cell: (l) => edit && <Button variant="link" onClick={() => open("adjustment", { preset: { layer: l.key } })}>Adjust</Button> },
  ];
  const moves: Col<Movement>[] = [
    { key: "date", head: "Date", sort: (m) => m.date, cell: (m) => date(m.date) }, { key: "type", head: "What", sort: (m) => m.type, cell: (m) => <>{TYPES[m.type]}{m.note && <span className="block text-soft">{m.note}</span>}</> }, { key: "ref", head: "Record", sort: (m) => m.refLabel, cell: (m) => <Mono>{m.refLabel}</Mono> }, { key: "sku", head: "SKU", sort: (m) => m.sku, cell: (m) => <Mono>{m.sku}</Mono> },
    { key: "batch", head: "Batch", cell: (m) => [m.batchReference, m.dispatchReference].filter(Boolean).join(", ") }, { key: "where", head: "Where", sort: (m) => m.location, cell: (m) => labelOf(m.location, s) }, { key: "qty", head: "Change", right: true, sort: (m) => m.quantity, cell: (m) => (m.quantity > 0 ? `+${m.quantity}` : `−${-m.quantity}`) },
  ];
  const adjust: Col<Adjustment>[] = [
    { key: "ref", head: "Adjustment", sort: (a) => a.reference, cell: (a) => <Mono>{a.reference}</Mono> }, { key: "date", head: "Date", sort: (a) => a.date, cell: (a) => date(a.date) }, { key: "sku", head: "SKU", sort: (a) => a.sku, cell: (a) => <Mono>{a.sku}</Mono> }, { key: "batch", head: "Batch", cell: (a) => a.batchReference }, { key: "where", head: "Where", cell: (a) => labelOf(a.location, s) },
    { key: "qty", head: "Change", right: true, cell: (a) => (a.kind === "INCREASE" ? `+${a.quantity}` : a.kind === "DECREASE" ? `−${a.quantity}` : `${a.quantity} brought back`) }, { key: "why", head: "Reason", cell: (a) => <>{a.reason}{a.notes && <span className="block text-soft">{a.notes}</span>}{a.allowNegative && <Badge tone="warn">Below zero allowed</Badge>}</> }, { key: "by", head: "By", cell: (a) => a.createdBy }, { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (a) => <RowMenu name={a.reference} path={`/adjustments/${a.id}`} body="The stock change is undone." /> },
  ];
  const none = <Empty title="No stock yet">Stock appears when a purchase arrives.</Empty>;
  return (
    <>
      <PageHead title="Inventory" note="Counts come from your purchases, dispatches, orders and returns.">{edit && <Button onClick={() => open("adjustment")}><SlidersHorizontal />Adjust stock</Button>}</PageHead>
      <Ready q={q}>{(d) => <Tabs value={tab} onChange={setTab} tabs={[
        { id: "stock", label: "By product", content: <DataTable rows={d.byVariant} cols={byVariant} search={(r) => [r.sku, r.name]} searchLabel="Search SKU" actions={<ExportButton report="inventory" />} empty={none} foot={(r) => total(r, 1, true)} /> },
        { id: "batch", label: "By batch", content: <DataTable rows={d.byBatch} cols={byBatch} search={(r) => [r.sku, r.reference]} searchLabel="Search batch or SKU" empty={none} foot={(r) => total(r, 2, false)} /> },
        { id: "layers", label: "Cost layers", content: <DataTable rows={d.layers.map((l) => ({ ...l, id: l.key }))} cols={layers} search={(l) => [l.sku, l.batchReference, l.dispatchReference]} searchLabel="Search stock" empty={none} /> },
        { id: "moves", label: "Movements", content: <DataTable rows={d.movements.filter((m) => !type || m.type === type)} cols={moves} search={(m) => [m.refLabel, m.sku, m.batchReference]} searchLabel="Search movements" filters={<Select aria-label="Type" className="h-9 w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>} actions={<ExportButton report="movements" />} empty={<Empty title="No movements" />} /> },
        { id: "adjust", label: "Adjustments", content: <DataTable rows={d.adjustments} cols={adjust} empty={<Empty title="No adjustments">Damaged, lost and found units appear here.</Empty>} /> },
      ]} />}</Ready>
    </>
  );
}
