import { useState, type ReactNode } from "react";
import { ChartCard, TEAL } from "@/components/charts";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { DateRange, type Range } from "@/components/DateRange";
import { Badge, Card, Empty, Money, Notice, PageHead, Ready, Select } from "@/components/ui/basics";
import { Tabs } from "@/components/ui/overlays";
import { query } from "@/lib/api";
import { useData, useSettings } from "@/lib/data";
import { date, monthLabel, shortDate } from "@/lib/format";
import type { Pnl, PnlView } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The statement, top to bottom. Each cost is shown as a minus. */
function Statement({ d, gst, ship }: { d: PnlView; gst: boolean; ship: boolean }) {
  const t = d.totals;
  const neg = (v: string) => -Number(v);
  const est = Number(t.estimatedFees), fees = Number(t.amazonFees);
  const rows: [ReactNode, number | string, string?][] = [
    ["Gross business, all orders", t.grossBusiness, "quiet"], ["Net sales, after returns and refunds", t.netSales, "head"],
    ...(gst ? [["GST on sales", neg(t.gst)] as [ReactNode, number]] : []),
    [<>Amazon fees {est > 0 && <Badge tone="warn" className="ml-1">{est === fees ? "All estimated" : <><Money value={est} /> estimated</>}</Badge>}</>, -fees], ...(ship ? [["Amazon delivery", neg(t.amazonShipping)] as [ReactNode, number]] : []), ["Product cost, with import and shipping", neg(t.productCost)], ["Packaging", neg(t.packagingCost)], ["Miscellaneous", neg(t.miscCost)], ["Return and refund losses", neg(t.returnLosses)], ["Stock losses and write-offs", neg(t.stockLosses)], ["Amazon reimbursements", t.reimbursements], ["Other business expenses", neg(t.otherExpenses)],
    ["Net profit or loss", t.netProfit, "total"],
  ];
  return <Card title="Statement"><table className="w-full text-sm"><tbody>{rows.map(([l, v, k], i) => <tr key={i} className={cn("border-b border-line/70 last:border-0", k === "head" && "font-medium", k === "quiet" && "text-soft", k === "total" && "border-t border-t-line-strong text-base font-semibold")}><td className="py-2">{l}</td><td className="py-2 pl-4 text-right"><Money value={v} signed={k === "total"} /></td></tr>)}</tbody></table>
    <p className="mt-3 text-sm text-soft">Cumulative profit at the start of these dates was <Money value={d.opening} />, and <Money value={d.closing} /> at the end.</p></Card>;
}

const N = (key: keyof Pnl, head: string, signed?: boolean): Col<any> => ({ key, head, right: true, sort: (r) => Number(r[key]), cell: (r) => <Money value={r[key]} signed={signed} /> });

export function ProfitLoss() {
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [group, setGroup] = useState("month");
  const [tab, setTab] = useState("periods");
  const s = useSettings();
  const q = useData<PnlView>(`/pnl${query({ ...range, group })}`);
  const label = (p: string) => (group === "month" ? monthLabel(p) : group === "week" ? `Week of ${shortDate(p)}` : date(p));
  const money: Col<any>[] = [N("grossBusiness", "Gross"), N("netSales", "Net sales"), N("gst", "GST"), N("amazonFees", "Fees"), N("productCost", "Product cost"), N("returnLosses", "Return losses"), N("reimbursements", "Reimbursed")];
  const profit = (name: string): Col<any>[] => [{ key: "name", head: name, sort: (r) => r.name, cell: (r) => r.name }, { key: "units", head: "Units kept", right: true, sort: (r) => Number(r.keptUnits), cell: (r) => Number(r.keptUnits) }, ...money, N("netProfit", "Profit/loss", true), { key: "margin", head: "Margin", right: true, sort: (r) => Number(r.margin), cell: (r) => (Number(r.netSales) ? `${Number(r.margin).toFixed(1)}%` : "–") }];
  const none = <Empty title="Nothing in these dates">Add orders or expenses, or change the dates.</Empty>;
  return (
    <>
      <PageHead title="Profit & loss" note={`What the business earned, whether or not Amazon or ${s?.uncleName ?? "Uncle"} has paid yet.`} />
      <div className="mb-4 flex flex-wrap gap-2"><DateRange value={range} onChange={setRange} /><Select aria-label="Group by" className="h-9 w-auto" value={group} onChange={(e) => setGroup(e.target.value)}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></Select><div className="sm:ml-auto"><ExportButton report="pnl" params={{ ...range, group }} /></div></div>
      <Ready q={q}>{(d) => (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2"><Statement d={d} gst={s?.deductGstInProfit ?? true} ship={s?.deductAmazonShippingInProfit ?? true} />
            <div className="space-y-4"><ChartCard title="Net profit by period" note="Red bars are losses" kind="signed" data={d.periods.map((p) => ({ x: label(p.period), v: Number(p.netProfit) }))} x="x" xLabel="Period" unit="money" series={[{ key: "v", label: "Net profit", color: TEAL }]} /><ChartCard title="Cumulative profit" kind="line" data={d.periods.map((p) => ({ x: label(p.period), v: Number(p.cumulative) }))} x="x" xLabel="Period" unit="money" series={[{ key: "v", label: "Cumulative profit", color: TEAL }]} /></div></div>
          <Tabs value={tab} onChange={setTab} tabs={[
            { id: "periods", label: "By period", content: <DataTable rows={d.periods.map((p) => ({ ...p, id: p.period }))} initialSort={{ key: "period", desc: true }} cols={[{ key: "period", head: "Period", sort: (r) => r.period, cell: (r) => <span className="whitespace-nowrap">{label(r.period)}</span> }, ...money, N("otherExpenses", "Expenses"), N("netProfit", "Profit/loss", true), { key: "cumulative", head: "Cumulative", right: true, sort: (r) => Number(r.cumulative), cell: (r) => <Money value={r.cumulative} signed /> }]} empty={none} /> },
            { id: "variant", label: "By variant", content: <DataTable rows={d.byVariant.map((r) => ({ ...r, id: r.name }))} cols={profit("SKU")} empty={none} /> },
            { id: "product", label: "By product", content: <DataTable rows={d.byProduct.map((r) => ({ ...r, id: r.name }))} cols={profit("Product")} empty={none} /> },
            { id: "expenses", label: "Expenses", content: <DataTable rows={d.expensesByCategory.map((r) => ({ ...r, id: r.name }))} cols={[{ key: "name", head: "Category", sort: (r) => r.name, cell: (r) => r.name }, { key: "amount", head: "Amount", right: true, sort: (r) => Number(r.amount), cell: (r) => <Money value={r.amount} /> }]} empty={none} /> },
          ]} />
          {(tab === "variant" || tab === "product") && Number(d.unassigned.netProfit) !== 0 && <Notice>Costs and income not tied to a product, such as advertising, add up to <Money value={d.unassigned.netProfit} /> and are not in this table.</Notice>}
          <p className="text-sm text-soft">Sales, returns and their costs count on the order date. Reimbursements count on the day received, and expenses on their own date.</p>
        </div>
      )}</Ready>
    </>
  );
}
