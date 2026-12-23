import { Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DateRange, type Range } from "@/components/DateRange";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Loading, Money, Mono, PageHead, Ready, Select, Status } from "@/components/ui/basics";
import { Tabs } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date, dateTime, int } from "@/lib/format";
import { labelOf, ORDER_VIEW_STATUSES } from "@/lib/labels";
import type { NumberRow, Order } from "@/lib/types";

/** Every product number ever given out, with what happened to it. */
function Numbers() {
  const q = useData<NumberRow[]>("/numbers");
  const WORDS: Record<string, string> = { ASSIGNED: "Given to", REASSIGNED: "Reused for", RELEASED: "Released by", KEPT_NOT_RETURNED: "Stays used by" };
  const cols: Col<NumberRow & { id: string }>[] = [
    { key: "n", head: "No.", sort: (r) => r.number, cell: (r) => <b className="num font-medium">{r.number}</b> },
    { key: "s", head: "Now", sort: (r) => r.status, cell: (r) => (r.status === "ACTIVE" ? <Badge tone="good">In use</Badge> : <Badge tone="note">Free for next sale</Badge>) },
    { key: "o", head: "Order", sort: (r) => r.amazonOrderId, cell: (r) => (r.orderId ? <Link className="text-brand hover:underline" to={`/orders/${r.orderId}`}><Mono>{r.amazonOrderId}</Mono></Link> : "–") },
    { key: "sku", head: "SKU", sort: (r) => r.sku, cell: (r) => (r.sku ? <Mono>{r.sku}</Mono> : "–") },
    { key: "h", head: "History", cell: (r) => <ol className="space-y-0.5">{r.events.map((e, i) => <li key={i}>{WORDS[e.type]} {e.amazonOrderId} ({e.sku}) <span className="text-soft">{dateTime(e.at)}{e.reason && e.type !== "ASSIGNED" ? `, ${e.reason}` : ""}</span></li>)}</ol> },
  ];
  return <Ready q={q}>{(rows) => <DataTable rows={rows.map((r) => ({ ...r, id: String(r.number) }))} cols={cols} search={(r) => [r.number, r.amazonOrderId, r.sku, ...r.events.map((e) => e.amazonOrderId)]} searchLabel="Search number or order" empty={<Empty title="No product numbers yet">Each unit you sell gets the next number.</Empty>} />}</Ready>;
}

export function Orders() {
  const q = useData<Order[]>("/orders");
  const open = useComposer();
  const go = useNavigate();
  const edit = useCanEdit();
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [status, setStatus] = useState("");
  const [sku, setSku] = useState("");
  const [tab, setTab] = useState("orders");
  const pay = params.get("view") ?? "";
  const cols: Col<Order>[] = [
    { key: "serial", head: "SL No.", sort: (o) => o.serial, cell: (o) => <span className="num text-soft">{o.serial}</span> },
    { key: "order", head: "Order", sort: (o) => o.orderDate, cell: (o) => <><Link to={`/orders/${o.id}`} className="hover:underline"><Mono>{o.amazonOrderId}</Mono></Link><span className="block whitespace-nowrap text-soft">{date(o.orderDate)}{o.customerName && `, ${o.customerName}`}</span></> },
    { key: "items", head: "Products", cell: (o) => o.items.map((i) => <span key={i.id} className="block whitespace-nowrap">{i.quantity} × <Mono>{i.sku}</Mono>{i.productNumbers.length > 0 && <span className="text-soft"> no. {i.productNumbers.join(", ")}</span>}</span>) },
    { key: "status", head: "Status", sort: (o) => o.displayStatus, cell: (o) => <div className="flex flex-col items-start gap-1"><Status code={o.displayStatus} />{o.returnStatus && <Status code={o.returnStatus} />}</div> },
    { key: "business", head: "Total business", right: true, sort: (o) => Number(o.totalBusiness), cell: (o) => <Money value={o.totalBusiness} /> },
    { key: "sales", head: "Total sales", right: true, sort: (o) => Number(o.totalSales), cell: (o) => <Money value={o.totalSales} /> },
    { key: "fees", head: "Fees", right: true, sort: (o) => Number(o.feesUsed), cell: (o) => <><Money value={o.feesUsed} />{Number(o.feesUsed) > 0 && <span className="block text-soft">{o.feesAreEstimated ? "Estimated" : "Actual"}</span>}</> },
    { key: "profit", head: "Profit/loss", right: true, sort: (o) => Number(o.profit), cell: (o) => <Money value={o.profit} signed /> },
    { key: "amazon", head: "Amazon paid", right: true, sort: (o) => (o.amazonAmountReceived === null ? null : Number(o.amazonAmountReceived)), cell: (o) => (o.amazonAmountReceived === null ? <span className="text-soft">Not yet</span> : <Money value={o.amazonAmountReceived} />) },
    { key: "due", head: "Owed to me", right: true, sort: (o) => Number(o.outstanding ?? 0), cell: (o) => (o.settlementKind === "PERIOD" ? <span className="text-soft">In {o.settlementReference}</span> : o.amazonAmountReceived === null ? "–" : <><Money value={o.outstanding} />{o.settlementState && <span className="block text-soft">{labelOf(o.settlementState, settings)}</span>}</>) },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (o) => <RowMenu name={`order ${o.amazonOrderId}`} path={`/orders/${o.id}`} body="Its stock and product numbers are released. To keep a record, edit the order and set it to Cancelled instead." onEdit={() => open("order", { record: o })} extra={[o.status !== "CANCELLED" && { label: "Record a return", icon: <RotateCcw />, onSelect: () => open("return", { preset: { orderId: o.id } }) }]} /> },
  ];
  return (
    <>
      <PageHead title="Orders">{edit && <Button variant="primary" onClick={() => open("order")}><Plus />Add order</Button>}</PageHead>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "orders", label: "Order register", content: <Ready q={q}>{(all) => {
          const skus = [...new Set(all.flatMap((o) => o.items.map((i) => i.sku)))].sort();
          const rows = all.filter((o) => (!range.from || o.orderDate >= range.from) && (!range.to || o.orderDate <= range.to) && (!status || o.displayStatus === status) && (!sku || o.items.some((i) => i.sku === sku)) &&
            (!pay || (pay === "unpaid" ? o.amazonAmountReceived === null && o.settlementId === null && o.status !== "CANCELLED" : pay === "owed" ? Number(o.outstanding ?? 0) > 0 : o.returnCount > 0)));
          return <DataTable rows={rows} cols={cols} onRow={(o) => go(`/orders/${o.id}`)} initialSort={{ key: "order", desc: true }} search={(o) => [o.amazonOrderId, o.customerName, o.pincode, o.state, o.serial, ...o.items.map((i) => i.sku)]} searchLabel="Search order, customer, pincode"
            filters={<><DateRange value={range} onChange={setRange} />
              <Select aria-label="Status" className="h-9 w-auto max-w-56" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{ORDER_VIEW_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s, settings)}</option>)}</Select>
              <Select aria-label="SKU" className="h-9 w-auto" value={sku} onChange={(e) => setSku(e.target.value)}><option value="">All SKUs</option>{skus.map((s) => <option key={s}>{s}</option>)}</Select>
              <Select aria-label="Payment and returns" className="h-9 w-auto" value={pay} onChange={(e) => setParams(e.target.value ? { view: e.target.value } : {})}><option value="">Paid and unpaid</option><option value="unpaid">Amazon hasn't paid</option><option value="owed">Owed to me</option><option value="returned">Has a return</option></Select></>}
            actions={<ExportButton report="sales" params={{ from: range.from, to: range.to }} />}
            foot={(r) => { const t = (k: "totalBusiness" | "totalSales" | "feesUsed" | "profit") => <td key={k} className="px-3 py-2.5 text-right"><Money value={r.reduce((n, o) => n + Number(o[k]), 0)} signed={k === "profit"} /></td>; return <tr><td className="py-2.5 pl-4" colSpan={2}>{int(r.length)} orders</td><td className="num px-3">{int(r.reduce((n, o) => n + (o.status === "CANCELLED" ? 0 : o.units), 0))} units</td><td />{t("totalBusiness")}{t("totalSales")}{t("feesUsed")}{t("profit")}<td colSpan={3} /></tr>; }}
            empty={all.length ? <Empty title="No orders match these filters">Change the dates or filters above.</Empty> : <Empty title="No orders yet" action={edit && <><Button variant="primary" onClick={() => open("order")}>Add an order</Button><Link to="/reports" className="inline-flex h-9 items-center px-3 text-sm text-brand">Import from a file</Link></>}>Add orders one at a time, or import them from a spreadsheet.</Empty>} />;
        }}</Ready> },
        { id: "numbers", label: "Product numbers", content: tab === "numbers" ? <Numbers /> : <Loading /> },
      ]} />
    </>
  );
}
