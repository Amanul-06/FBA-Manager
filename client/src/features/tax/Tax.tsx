import { Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { DateRange, type Range } from "@/components/DateRange";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Money, Mono, PageHead, Ready, Select } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData } from "@/lib/data";
import { date } from "@/lib/format";
import type { TaxRow } from "@/lib/types";

export function Tax() {
  const q = useData<TaxRow[]>("/tax");
  const open = useComposer();
  const edit = useCanEdit();
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [type, setType] = useState("");
  const cols: Col<TaxRow>[] = [
    { key: "date", head: "Date", sort: (t) => t.date, cell: (t) => date(t.date) }, { key: "type", head: "Type", sort: (t) => t.type, cell: (t) => <>{t.type}{t.manual && <Badge className="ml-2">By hand</Badge>}</> }, { key: "ref", head: "Reference", sort: (t) => t.reference, cell: (t) => <>{t.reference ? <Mono>{t.reference}</Mono> : "–"}{t.notes && <span className="block text-soft">{t.notes}</span>}</> }, { key: "sku", head: "SKU", cell: (t) => (t.sku ? <Mono>{t.sku}</Mono> : "–") },
    { key: "value", head: "Taxable value", right: true, sort: (t) => Number(t.taxableValue), cell: (t) => <Money value={t.taxableValue} /> }, { key: "in", head: "GST collected", right: true, sort: (t) => Number(t.gstCollected), cell: (t) => <Money value={t.gstCollected} /> }, { key: "out", head: "GST paid", right: true, sort: (t) => Number(t.gstPaid), cell: (t) => <Money value={t.gstPaid} /> }, { key: "over", head: "Override", right: true, cell: (t) => <Money value={t.taxPaidOverride} /> }, { key: "net", head: "Net tax", right: true, sort: (t) => Number(t.net), cell: (t) => <b className="font-medium"><Money value={t.net} /></b> },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (t) => t.manual && <RowMenu name={`${t.type} record`} path={`/tax/${t.id}`} onEdit={() => open("tax", { record: t })} /> },
  ];
  return (
    <>
      <PageHead title="Tax" note="GST tracked from your orders, imports and expenses. This is a record for your accountant, not a GST return.">{edit && <Button onClick={() => open("tax")}><Plus />Add correction</Button>}</PageHead>
      <Ready q={q}>{(all) => <DataTable rows={all.filter((t) => (!type || t.type === type) && (!range.from || t.date >= range.from) && (!range.to || t.date <= range.to))} cols={cols} search={(t) => [t.reference, t.sku, t.type, t.notes]} searchLabel="Search tax records"
        filters={<><DateRange value={range} onChange={setRange} /><Select aria-label="Type" className="h-9 w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">All types</option>{[...new Set(all.map((t) => t.type))].map((x) => <option key={x}>{x}</option>)}</Select></>} actions={<ExportButton report="tax" params={{ ...range }} />}
        foot={(r) => <tr><td colSpan={4} className="py-2.5 pl-4">Total</td>{(["taxableValue", "gstCollected", "gstPaid"] as const).map((k) => <td key={k} className="px-3 text-right"><Money value={r.reduce((n, t) => n + Number(t[k]), 0)} /></td>)}<td /><td className="px-3 text-right"><Money value={r.reduce((n, t) => n + Number(t.net), 0)} /></td><td /></tr>}
        empty={<Empty title="No tax records yet">GST appears here when you add orders.</Empty>} />}</Ready>
    </>
  );
}
