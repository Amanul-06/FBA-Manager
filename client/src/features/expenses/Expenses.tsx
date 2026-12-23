import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { DateRange, type Range } from "@/components/DateRange";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Money, Mono, PageHead, Ready, Select } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData } from "@/lib/data";
import { date } from "@/lib/format";
import type { Expense } from "@/lib/types";

export function Expenses() {
  const q = useData<Expense[]>("/expenses");
  const open = useComposer();
  const edit = useCanEdit();
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [cat, setCat] = useState("");
  const cols: Col<Expense>[] = [
    { key: "date", head: "Date", sort: (x) => x.date, cell: (x) => date(x.date) }, { key: "cat", head: "Category", sort: (x) => x.category, cell: (x) => x.category }, { key: "what", head: "Description", sort: (x) => x.description, cell: (x) => <>{x.description}{x.alreadyCounted && <Badge className="ml-2">Counted elsewhere</Badge>}{x.notes && <span className="block text-soft">{x.notes}</span>}</> },
    { key: "rel", head: "Related to", cell: (x) => (x.amazonOrderId || x.batchReference ? <Mono>{x.amazonOrderId ?? x.batchReference}</Mono> : "–") }, { key: "net", head: "Before GST", right: true, sort: (x) => Number(x.amountBeforeGst), cell: (x) => <Money value={x.amountBeforeGst} /> }, { key: "gst", head: "GST", right: true, sort: (x) => Number(x.gst), cell: (x) => <Money value={x.gst} /> }, { key: "total", head: "Total paid", right: true, sort: (x) => Number(x.totalPaid), cell: (x) => <b className="font-medium"><Money value={x.totalPaid} /></b> }, { key: "by", head: "Paid by", sort: (x) => x.paidBy, cell: (x) => x.paidBy ?? "–" },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (x) => <RowMenu name={x.description} path={`/expenses/${x.id}`} onEdit={() => open("expense", { record: x })} /> },
  ];
  return (
    <>
      <PageHead title="Expenses" note="Running costs outside your purchases, dispatches and orders.">{edit && <Button variant="primary" onClick={() => open("expense")}><Plus />Add expense</Button>}</PageHead>
      <Ready q={q}>{(all) => <DataTable rows={all.filter((x) => (!cat || x.category === cat) && (!range.from || x.date >= range.from) && (!range.to || x.date <= range.to))} cols={cols} onRow={edit ? (x) => open("expense", { record: x }) : undefined} search={(x) => [x.description, x.category, x.paidBy, x.notes]} searchLabel="Search expenses"
        filters={<><DateRange value={range} onChange={setRange} /><Select aria-label="Category" className="h-9 w-auto" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All categories</option>{[...new Set(all.map((x) => x.category))].sort().map((c) => <option key={c}>{c}</option>)}</Select></>} actions={<ExportButton report="expenses" params={{ ...range }} />}
        foot={(r) => <tr><td colSpan={4} className="py-2.5 pl-4">Total</td>{(["amountBeforeGst", "gst", "totalPaid"] as const).map((k) => <td key={k} className="px-3 text-right"><Money value={r.reduce((n, x) => n + Number(x[k]), 0)} /></td>)}<td colSpan={2} /></tr>}
        empty={all.length ? <Empty title="No expenses match these filters" /> : <Empty title="No expenses yet">Add advertising, storage, travel and other running costs.</Empty>} />}</Ready>
    </>
  );
}
