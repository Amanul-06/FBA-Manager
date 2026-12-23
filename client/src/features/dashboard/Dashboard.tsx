import { AlertTriangle, ArrowRight, CheckCircle2, Info, OctagonAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChartCard, ORANGE, TEAL } from "@/components/charts";
import { DateRange, type Range } from "@/components/DateRange";
import { Badge, Button, Card, Empty, Facts, Money, PageHead, Ready, Select } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { query } from "@/lib/api";
import { useData, useSettings } from "@/lib/data";
import { int, monthLabel, plural, shortDate } from "@/lib/format";
import { labelOf, ORDER_VIEW_STATUSES } from "@/lib/labels";
import type { AttentionItem, Dashboard as Data, Product, Purchase } from "@/lib/types";
import { cn } from "@/lib/utils";

function Headline({ label, value, note, signed }: { label: string; value: ReactNode; note: ReactNode; signed?: string }) {
  return <div className="px-5 py-4"><p className="text-sm text-soft">{label}</p><p className={cn("mt-1 text-[1.75rem] leading-tight font-semibold tracking-tight", signed && (Number(signed) < 0 ? "text-bad" : ""))}>{value}</p><p className="mt-1 text-sm text-soft">{note}</p></div>;
}

const ICON = { warning: [AlertTriangle, "text-warn"], critical: [OctagonAlert, "text-bad"], info: [Info, "text-note"] } as const;
function Attention({ items }: { items: AttentionItem[] }) {
  return (
    <Card title="Needs attention" flush className="h-full">
      {items.length === 0 ? <div className="flex items-center gap-2.5 px-5 pt-1 pb-5 text-sm"><CheckCircle2 className="size-4 text-good" aria-hidden />Nothing is waiting on you.</div> : (
        <ul className="max-h-88 divide-y divide-line overflow-y-auto border-t border-line">{items.map((i) => {
          const [Icon, cls] = ICON[i.tone];
          return <li key={i.title}><Link to={i.link} className="group flex items-start gap-3 px-5 py-3 text-sm hover:bg-wash/60 focus-visible:outline-offset-[-2px]"><Icon className={cn("mt-0.5 size-4 shrink-0", cls)} aria-label={i.tone} /><span className="min-w-0 flex-1"><span className="font-medium">{i.title}</span><span className="block text-soft">{i.detail}</span></span><ArrowRight className="mt-0.5 size-4 shrink-0 text-soft opacity-0 group-hover:opacity-100" aria-hidden /></Link></li>;
        })}</ul>
      )}
    </Card>
  );
}

/** Where every unit is now, as one bar from purchase to sale. */
function StockFlow({ d }: { d: Data }) {
  const parts = [["At my location", d.stock.own, "#0b5d59", "text-white"], ["At Amazon", d.stock.amazon, "#008f88", "text-white"]] as const;
  const total = d.stock.own + d.stock.amazon;
  return (
    <Card title="Stock on hand" note={<><Money value={d.stock.value} /> at cost</>} actions={<Link to="/inventory" className="text-sm text-brand underline-offset-4 hover:underline">Open inventory</Link>}>
      <div className="flex h-7 gap-0.5" aria-hidden>{total === 0 ? <div className="flex-1 rounded bg-wash" /> : parts.map(([l, n, c, t]) => n > 0 && <div key={l} style={{ flexGrow: n, background: c }} className={cn("flex min-w-8 items-center rounded px-2 text-sm font-medium", t)}>{n}</div>)}</div>
      <ul className="mt-2 flex flex-wrap gap-x-4 text-sm text-soft">{parts.map(([l, n, c]) => <li key={l} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: c }} />{l} <b className="num font-medium text-ink">{int(n)}</b></li>)}</ul>
      <Facts className="mt-2" items={[["Units purchased", int(d.stock.purchased)], ["Units dispatched", int(d.stock.dispatched)], ["Units sold, before returns", int(d.totals.units)], ["Units returned", int(d.totals.returnedUnits)], ["Refunded without return", int(d.totals.refundedNotReturnedUnits)]]} />
    </Card>
  );
}

export function Dashboard() {
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [f, setF] = useState({ variantId: "", batchId: "", status: "" });
  const q = useData<Data>(`/dashboard${query({ ...range, ...f })}`);
  const products = useData<Product[]>("/products").data ?? [];
  const batches = useData<Purchase[]>("/purchases").data ?? [];
  const settings = useSettings();
  const open = useComposer();
  const uncle = settings?.uncleName ?? "Uncle";
  const pick = (k: keyof typeof f, all: string, options: [string, string][]) => <Select aria-label={all} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="h-9 w-auto max-w-52"><option value="">{all}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>;
  return (
    <>
      <PageHead title="Dashboard" />
      <div className="mb-4 flex flex-wrap gap-2">
        <DateRange value={range} onChange={setRange} />
        {pick("variantId", "All products", products.flatMap((p) => p.variants.map((v): [string, string] => [v.id, v.sku])))}
        {pick("batchId", "All batches", batches.map((b) => [b.id, b.reference]))}
        {pick("status", "All order statuses", ORDER_VIEW_STATUSES.map((s) => [s, labelOf(s, settings)]))}
        {(f.variantId || f.batchId || f.status) && <Button variant="ghost" onClick={() => setF({ variantId: "", batchId: "", status: "" })}>Clear filters</Button>}
      </div>
      <Ready q={q}>{(d) => d.empty ? (
        <Card><Empty title="Let's record your first stock" action={<><Button variant="primary" onClick={() => open(products.some((p) => p.variants.length) ? "purchase" : "product")}>{products.some((p) => p.variants.length) ? "Add a purchase" : "Add a product"}</Button><Link to="/reports" className="inline-flex h-9 items-center px-3 text-sm text-brand">Import from a file</Link></>}>Work in this order: add products, record a purchase, send a dispatch to Amazon, then add orders.</Empty></Card>
      ) : <Loaded d={d} uncle={uncle} gst={settings?.deductGstInProfit ?? true} />}</Ready>
    </>
  );
}

function Loaded({ d, uncle, gst }: { d: Data; uncle: string; gst: boolean }) {
  const label = (p: string) => (d.grouping === "month" ? monthLabel(p) : shortDate(p));
  const per = { day: "Day", week: "Week from", month: "Month" }[d.grouping];
  const series = d.series.map((r) => ({ x: label(r.period), sales: Number(r.netSales), profit: Number(r.netProfit), cumulative: Number(r.cumulative) }));
  const owed = Number(d.money.owed);
  const estimated = Number(d.totals.estimatedFees) > 0;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <div className="space-y-4">
          <section className="grid divide-line rounded-lg border border-line bg-surface max-sm:divide-y sm:grid-cols-3 sm:divide-x" aria-label="Key figures">
            <Headline label={d.scoped ? "Profit from these products" : "Total profit"} signed={d.totals.netProfit} value={<Money value={d.totals.netProfit} />} note={estimated ? "Some fees are estimates" : "All fees are actual"} />
            <Headline label="Amazon has paid" value={<Money value={d.money.amazonReceived} />} note={`into ${uncle}'s account`} />
            <Headline label={owed < 0 ? `${uncle} paid in advance` : `${uncle} owes me`} value={<Money value={Math.abs(owed)} />} note={<>of <Money value={d.money.due} /> due</>} />
          </section>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Sales and profit" actions={<Link to="/profit-loss" className="text-sm text-brand underline-offset-4 hover:underline">Full breakdown</Link>}>
              <Facts items={[["Total business", <Money value={d.totals.grossBusiness} />], ["Total sales", <Money value={d.totals.netSales} />], ["Amazon fees", <Money value={-Number(d.totals.amazonFees)} />], ...(gst ? [["GST", <Money value={-Number(d.totals.gst)} />] as [string, ReactNode]] : []), ["Amazon reimbursements", <Money value={d.totals.reimbursements} />], ["Cumulative profit/loss", <Money value={d.cumulative} signed />]]} />
            </Card>
            <Card title={`Money from ${uncle}`} actions={<Link to="/settlements" className="text-sm text-brand underline-offset-4 hover:underline">Open settlements</Link>}>
              <Facts items={[["Due to me", <Money value={d.money.due} />], ["Received so far", <Money value={d.money.paid} />], ["Open settlements", <span>{Number(d.money.openSettlementAmount) > 0 && <Badge tone="warn" className="mr-2">{d.money.openSettlements} open</Badge>}<Money value={d.money.openSettlementAmount} /></span>], ["Paid orders not settled yet", <span>{d.money.unsettledOrders > 0 && <span className="mr-2 font-normal text-soft">{plural(d.money.unsettledOrders, "order")}</span>}<Money value={d.money.unsettledOrderAmount} /></span>], ["Unmatched payments", <Money value={d.money.unallocated} />]]} />
              <p className="mt-2 text-sm text-soft">Always covers all dates and products.</p>
            </Card>
          </div>
        </div>
        <Attention items={d.attention} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Sales over time" data={series} x="x" xLabel={per} unit="money" series={[{ key: "sales", label: "Total sales", color: TEAL }]} />
        <ChartCard title="Profit and loss over time" note="Red bars are losses" kind="signed" data={series} x="x" xLabel={per} unit="money" series={[{ key: "profit", label: "Net profit", color: TEAL }]} />
        <ChartCard title="Cumulative profit" kind="line" data={series} x="x" xLabel={per} unit="money" series={[{ key: "cumulative", label: "Cumulative profit", color: TEAL }]} />
        <StockFlow d={d} />
        <ChartCard title="Sales by product" horizontal data={d.byVariant.map((v) => ({ x: v.sku, sales: Number(v.sales) }))} x="x" xLabel="SKU" unit="money" series={[{ key: "sales", label: "Total sales", color: TEAL }]} />
        <ChartCard title="Units sold by product" note="Before returns" horizontal data={d.byVariant.map((v) => ({ x: v.sku, units: v.units }))} x="x" xLabel="SKU" unit="count" series={[{ key: "units", label: "Units sold", color: TEAL }]} />
        <ChartCard title="Returns by product" stacked horizontal data={d.byVariant.map((v) => ({ x: v.sku, back: v.returned, lost: v.notReturned }))} x="x" xLabel="SKU" unit="count" series={[{ key: "back", label: "Came back", color: TEAL }, { key: "lost", label: "Refunded, not returned", color: ORANGE }]} />
        <ChartCard title="Where stock is" stacked horizontal data={d.stock.byVariant.map((v) => ({ x: v.sku, own: v.own, amazon: v.amazon }))} x="x" xLabel="SKU" unit="count" series={[{ key: "own", label: "My location", color: TEAL }, { key: "amazon", label: "Amazon", color: ORANGE }]} />
        <ChartCard title="Monthly expenses" note="Not counting purchases and dispatches" data={d.monthlyExpenses.map((m) => ({ x: monthLabel(m.month), amount: Number(m.amount) }))} x="x" xLabel="Month" unit="money" series={[{ key: "amount", label: "Expenses", color: TEAL }]} />
        <ChartCard title="Settlement history" note="All dates" data={d.settlementHistory.map((m) => ({ x: monthLabel(m.month), due: Number(m.due), paid: Number(m.paid) }))} x="x" xLabel="Month" unit="money" series={[{ key: "due", label: "Became due", color: TEAL }, { key: "paid", label: `Received from ${uncle}`, color: ORANGE }]} />
      </div>
    </div>
  );
}
