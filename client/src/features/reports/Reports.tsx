import { FileDown, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { DateRange, type Range } from "@/components/DateRange";
import { ExportButton } from "@/components/DataTable";
import { Badge, Button, Card, Notice, PageHead, Select } from "@/components/ui/basics";
import { api, download } from "@/lib/api";
import { useCanEdit, useChange, useSettings } from "@/lib/data";
import { plural } from "@/lib/format";
import type { ImportResult } from "@/lib/types";

const REPORTS: [string, string, string][] = [["sales", "Sales", "One line per product sold, with fees, costs and profit"], ["purchases", "Purchases", "Batches with cost per unit"], ["dispatches", "Dispatches", "What was sent and received"], ["inventory", "Inventory", "Current stock and its value. Dates don't apply."], ["movements", "Stock movements", "Every change to stock"], ["returns", "Returns", "Condition, refunds and restocking"], ["reimbursements", "Reimbursements", "Claims and amounts received"], ["expenses", "Expenses", "Running costs"], ["pnl", "Profit and loss", "By day, week or month"], ["tax", "Tax", "GST collected and paid"], ["settlements", "Settlements", "Due, received and balance"], ["payments", "Payments received", "Each payment and what it covered"]];
const KINDS: Record<string, [string, string]> = {
  orders: ["Orders", "One row per product. Repeat the order ID for orders with several products. Amazon's own order report also works."],
  amounts: ["Amazon amounts and actual fees", "Updates orders you already have: actual fees, the amount received, delivery and tax."],
  expenses: ["Expenses", "Rows that look like duplicates are held back."],
  products: ["Products", "One row per SKU. Products are created if they don't exist."],
};

function Import() {
  const [kind, setKind] = useState("orders");
  const [file, setFile] = useState<File | null>(null);
  const [res, setRes] = useState<ImportResult | null>(null);
  const [done, setDone] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const run = useChange(({ f, commit }: { f: File; commit: boolean }) => { const b = new FormData(); b.set("file", f); return api.post<ImportResult>(`/import/${kind}${commit ? "?commit=true" : ""}`, b); });
  const reset = () => { setFile(null); setRes(null); setDone(false); if (input.current) input.current.value = ""; };
  const check = async (f: File) => { setFile(f); setDone(false); setRes(null); try { setRes(await run.mutateAsync({ f, commit: false })); } catch { reset(); } };
  const commit = async () => { try { const r = await run.mutateAsync({ f: file!, commit: true }); setRes(r); setDone(true); if (r.saved) toast.success(`${plural(r.saved, "record")} imported`); } catch { /* the message is already shown */ } };
  return (
    <Card title="Import from a file" note="CSV or Excel. You see a check of every row before anything is saved.">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="What to import" className="h-9 w-auto" value={kind} onChange={(e) => { setKind(e.target.value); reset(); }}>{Object.entries(KINDS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Button onClick={() => void download(`/import/${kind}/template.csv`).catch((e) => toast.error(e.message))}><FileDown />Get template</Button>
        <input ref={input} type="file" accept=".csv,.txt,.tsv,.xlsx" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => e.target.files?.[0] && void check(e.target.files[0])} />
        <Button variant="primary" busy={run.isPending && !res} onClick={() => input.current?.click()}><Upload />Choose file</Button>
      </div>
      <p className="mt-2 text-sm text-soft">{KINDS[kind]![1]}</p>
      {res && <div className="mt-4">
        <Notice tone={done ? (res.failed ? "warn" : "good") : res.failed ? "warn" : "note"}>{done ? `${plural(res.saved, "record")} imported from ${file?.name}. ${res.failed ? `${res.failed} skipped.` : ""}` : `${file?.name}: ${res.ready} ready to import, ${res.failed} with a problem. Nothing is saved yet.`}</Notice>
        <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line text-sm">{res.results.map((r, i) => <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"><span className="num w-16 text-soft">Row {r.rows[0]}</span><b className="font-medium">{r.key}</b><span className="min-w-0 flex-1 text-soft">{r.error ?? r.summary}</span><Badge tone={r.error ? "bad" : "good"}>{r.error ? "Skipped" : done ? "Imported" : "Ready"}</Badge></li>)}</ul>
        <div className="mt-3 flex gap-2">{!done && res.ready > 0 && <Button variant="primary" busy={run.isPending} onClick={() => void commit()}>Import {plural(res.ready, "record")}</Button>}<Button onClick={reset}>{done ? "Import another file" : "Cancel"}</Button></div>
      </div>}
    </Card>
  );
}

export function Reports() {
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [group, setGroup] = useState("month");
  const [busy, setBusy] = useState(false);
  const edit = useCanEdit();
  const uncle = useSettings()?.uncleName ?? "Uncle";
  return (
    <>
      <PageHead title="Reports & import" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Export a report" actions={<><DateRange value={range} onChange={setRange} /><Select aria-label="Profit and loss periods" className="h-9 w-auto" value={group} onChange={(e) => setGroup(e.target.value)}><option value="day">Daily P&L</option><option value="week">Weekly P&L</option><option value="month">Monthly P&L</option></Select></>}>
          <ul className="divide-y divide-line">{REPORTS.map(([id, name, what]) => <li key={id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><span><b className="font-medium">{name}</b><span className="block text-soft">{what}</span></span><ExportButton report={id} params={{ ...range, group }} /></li>)}
            <li className="flex items-center justify-between gap-3 py-2.5 text-sm"><span><b className="font-medium">Statement for {uncle}</b><span className="block text-soft">One page with the balance, ready to share</span></span><Button busy={busy} onClick={async () => { setBusy(true); try { await download("/statement.pdf"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}><FileDown />PDF</Button></li></ul>
        </Card>
        {edit && <Import />}
      </div>
    </>
  );
}
