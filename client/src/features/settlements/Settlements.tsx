import { FileText, HandCoins, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Facts, Money, Mono, Notice, PageHead, Ready, Select, Status } from "@/components/ui/basics";
import { Modal, Tabs } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { download } from "@/lib/api";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date, plural } from "@/lib/format";
import type { Payment, Settlement, SettlementData, UnsettledOrder } from "@/lib/types";

const covers = (s: Settlement) => (s.kind === "PERIOD" ? `${date(s.periodStart)} to ${date(s.periodEnd)}` : plural(s.orders.length, "order"));

function Detail({ s, onClose }: { s: Settlement; onClose: () => void }) {
  return (
    <Modal wide title={`Settlement ${s.reference}`} note={covers(s)} onClose={onClose}>
      <div className="grid gap-6 sm:grid-cols-2">
        <Facts items={[["Amazon paid", <Money value={s.amazonAmount} />], [s.shippingAlreadyDeducted ? "Delivery, already deducted" : "Delivery cost", s.shippingAlreadyDeducted ? <span className="text-soft">(<Money value={s.shippingCost} />)</span> : <Money value={-Number(s.shippingCost)} />], [s.gstOverridden ? "Tax, entered by hand" : "GST", <Money value={-Number(s.gst)} />], [<b className="text-ink">Due to me</b>, <Money value={s.due} />], ["Received", <Money value={s.paid} />], ["Still owed", <Money value={s.remaining} />]]} />
        <div><h3 className="mb-1 text-sm font-semibold">Payments</h3>{s.payments.length ? <Facts items={s.payments.map((p) => [<><Mono>{p.reference}</Mono> {date(p.date)}</>, <Money value={p.amount} />])} /> : <p className="text-sm text-soft">Nothing received yet.</p>}</div>
      </div>
      {s.kind === "ORDERS" && s.orders.some((o) => o.amazonAmountReceived !== null) && Number(s.amazonAmount) - Number(s.shippingCost) - Number(s.gst) !== Number(s.due) && <p className="mt-2 text-sm text-soft">Delivery was already deducted on some of these orders, so it isn't subtracted again.</p>}
      {s.ordersDifference !== null && Number(s.ordersDifference) !== 0 && <Notice tone="warn" className="mt-4">The linked orders add up to <Money value={Number(s.amazonAmount) - Number(s.ordersDifference)} />, which is <Money value={Math.abs(Number(s.ordersDifference))} /> {Number(s.ordersDifference) > 0 ? "less" : "more"} than this statement. The statement is what counts here.</Notice>}
      {s.orders.length > 0 && <><h3 className="mt-5 mb-1 text-sm font-semibold">Orders</h3><Facts items={s.orders.map((o) => [<Link to={`/orders/${o.id}`} className="hover:underline"><Mono>{o.amazonOrderId}</Mono> {o.customerName}</Link>, o.amazonAmountReceived === null ? "Not paid yet" : <><Money value={o.due} /> <span className="font-normal text-soft">of <Money value={o.amazonAmountReceived} /></span></>])} /></>}
      {s.notes && <p className="mt-4 text-sm">{s.notes}</p>}
    </Modal>
  );
}

export function Settlements() {
  const q = useData<SettlementData>("/settlements");
  const settings = useSettings();
  const uncle = settings?.uncleName ?? "Uncle";
  const open = useComposer();
  const edit = useCanEdit();
  const [tab, setTab] = useState("settlements");
  const [state, setState] = useState("");
  const [view, setView] = useState<Settlement | null>(null);
  const [busy, setBusy] = useState(false);
  const statement = async () => { setBusy(true); try { await download("/statement.pdf"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const cols: Col<Settlement>[] = [
    { key: "ref", head: "Settlement", sort: (s) => s.date, cell: (s) => <><Mono>{s.reference}</Mono><span className="block text-soft">{date(s.date)}</span></> }, { key: "covers", head: "Covers", cell: covers },
    { key: "amazon", head: "Amazon paid", right: true, sort: (s) => Number(s.amazonAmount), cell: (s) => <Money value={s.amazonAmount} /> }, { key: "ship", head: "Delivery", right: true, sort: (s) => Number(s.shippingCost), cell: (s) => <><Money value={s.shippingCost} />{s.shippingAlreadyDeducted && <span className="block text-soft">Already out</span>}</> }, { key: "gst", head: "GST/tax", right: true, sort: (s) => Number(s.gst), cell: (s) => <><Money value={s.gst} />{s.gstOverridden && <span className="block text-soft">By hand</span>}</> },
    { key: "due", head: "Due to me", right: true, sort: (s) => Number(s.due), cell: (s) => <Money value={s.due} /> }, { key: "paid", head: "Received", right: true, sort: (s) => Number(s.paid), cell: (s) => <><Money value={s.paid} />{s.lastPaymentDate && <span className="block text-soft">{date(s.lastPaymentDate)}</span>}</> }, { key: "left", head: "Still owed", right: true, sort: (s) => Number(s.remaining), cell: (s) => <b className="font-medium"><Money value={s.remaining} /></b> },
    { key: "state", head: "Status", sort: (s) => s.state, cell: (s) => <Status code={s.state} /> },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (s) => <RowMenu name={s.reference} path={`/settlements/${s.id}`} body="Its orders become unsettled again." onEdit={() => open("settlement", { record: s })} extra={[Number(s.remaining) > 0 && { label: "Record a payment", icon: <HandCoins />, onSelect: () => open("payment", { preset: { settlementId: s.id } }) }]} /> },
  ];
  const pays: Col<Payment>[] = [
    { key: "ref", head: "Payment", sort: (p) => p.date, cell: (p) => <><Mono>{p.reference}</Mono><span className="block text-soft">{date(p.date)}</span></> }, { key: "method", head: "Method", sort: (p) => p.method, cell: (p) => p.method ?? "–" }, { key: "amount", head: "Amount", right: true, sort: (p) => Number(p.amount), cell: (p) => <Money value={p.amount} /> },
    { key: "for", head: "Paid for", cell: (p) => (p.settlements.length ? p.settlements.map((x) => <span key={x.settlementId} className="block"><Mono>{x.reference}</Mono> <Money value={x.amount} /></span>) : "–") }, { key: "rest", head: "Not matched", right: true, sort: (p) => Number(p.unallocated), cell: (p) => (Number(p.unallocated) > 0 ? <Badge tone="note"><Money value={p.unallocated} /></Badge> : "–") }, { key: "notes", head: "Notes", cell: (p) => p.notes },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (p) => <RowMenu name={p.reference} path={`/payments/${p.id}`} body="The amount becomes owed again." onEdit={() => open("payment", { record: p })} /> },
  ];
  const loose: Col<UnsettledOrder>[] = [
    { key: "order", head: "Order", sort: (o) => o.orderDate, cell: (o) => <><Link to={`/orders/${o.id}`} className="hover:underline"><Mono>{o.amazonOrderId}</Mono></Link><span className="block whitespace-nowrap text-soft">{date(o.orderDate)}{o.customerName && `, ${o.customerName}`}</span></> }, { key: "status", head: "Status", cell: (o) => <Status code={o.status} /> }, { key: "paid", head: "Amazon paid", right: true, sort: (o) => Number(o.amazonAmountReceived ?? -1), cell: (o) => (o.amazonAmountReceived === null ? <span className="text-soft">Not yet</span> : <Money value={o.amazonAmountReceived} />) }, { key: "due", head: "Due to me", right: true, sort: (o) => Number(o.due), cell: (o) => (o.amazonAmountReceived === null ? "–" : <Money value={o.due} />) },
  ];
  return (
    <>
      <PageHead title="Settlements" note={`What Amazon paid into ${uncle}'s account, and what has reached you.`}><Button busy={busy} onClick={() => void statement()}><FileText />Statement for {uncle}</Button>{edit && <><Button onClick={() => open("settlement")}><Plus />Add settlement</Button><Button variant="primary" onClick={() => open("payment")}><HandCoins />Record payment</Button></>}</PageHead>
      <Ready q={q}>{(d) => {
        const p = d.position, owed = Number(p.owed);
        const ready = d.unsettledOrders.filter((o) => o.amazonAmountReceived !== null);
        return (
          <>
            <section aria-label="Balance" className="mb-5 grid gap-y-4 rounded-lg border border-line bg-surface p-5 sm:grid-cols-4">
              {([["Amazon paid in total", p.amazonReceived], ["Due to me", p.due], [`Received from ${uncle}`, p.paid], [owed < 0 ? "Paid in advance" : `${uncle} owes me`, Math.abs(owed)]] as const).map(([l, v], i) => <div key={l} className={i === 3 ? "sm:border-l sm:border-line sm:pl-5" : ""}><p className="text-sm text-soft">{l}</p><p className="mt-0.5 text-xl font-semibold"><Money value={v} /></p></div>)}
            </section>
            {ready.length > 0 && edit && <Notice className="mb-4">Amazon has paid for {plural(ready.length, "order")} that {ready.length === 1 ? "is" : "are"} not in a settlement. <Button variant="link" onClick={() => open("settlement", { preset: { orderIds: ready.map((o) => o.id) } })}>Settle {ready.length === 1 ? "it" : "them"} now</Button></Notice>}
            <Tabs value={tab} onChange={setTab} tabs={[
              { id: "settlements", label: "Settlements", content: <DataTable rows={d.settlements.filter((s) => !state || s.state === state)} cols={cols} onRow={setView} search={(s) => [s.reference, s.notes, ...s.orders.map((o) => o.amazonOrderId)]} searchLabel="Search settlement or order" filters={<Select aria-label="Status" className="h-9 w-auto" value={state} onChange={(e) => setState(e.target.value)}><option value="">All statuses</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partly paid</option><option value="PAID">Paid</option></Select>} actions={<ExportButton report="settlements" />} empty={d.settlements.length ? <Empty title="No settlements with this status" /> : <Empty title="No settlements yet" action={edit && <Button variant="primary" onClick={() => open("settlement")}>Add a settlement</Button>}>Enter what Amazon paid on your orders, then group them here.</Empty>} /> },
              { id: "payments", label: `Payments from ${uncle}`, content: <DataTable rows={d.payments} cols={pays} search={(x) => [x.reference, x.method, x.notes, ...x.settlements.map((s) => s.reference)]} searchLabel="Search payments" actions={<ExportButton report="payments" />} empty={<Empty title="No payments yet">Record each amount {uncle} sends you.</Empty>} /> },
              { id: "orders", label: `Unsettled orders (${d.unsettledOrders.length})`, content: <DataTable rows={d.unsettledOrders} cols={loose} search={(o) => [o.amazonOrderId, o.customerName]} searchLabel="Search orders" empty={<Empty title="Every order is settled" />} /> },
            ]} />
          </>
        );
      }}</Ready>
      {view && <Detail s={view} onClose={() => setView(null)} />}
    </>
  );
}
