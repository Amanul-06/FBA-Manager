import { PackageCheck, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Money, Mono, PageHead, Ready } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData } from "@/lib/data";
import { date, int } from "@/lib/format";
import type { Dispatch } from "@/lib/types";

export function Dispatches() {
  const q = useData<Dispatch[]>("/dispatches");
  const open = useComposer();
  const edit = useCanEdit();
  const [view, setView] = useState<Dispatch | null>(null);
  const cols: Col<Dispatch>[] = [
    { key: "ref", head: "Dispatch", sort: (d) => d.reference, cell: (d) => <Mono>{d.reference}</Mono> },
    { key: "date", head: "Sent", sort: (d) => d.dispatchDate, cell: (d) => date(d.dispatchDate) },
    { key: "to", head: "Warehouse", sort: (d) => d.destination, cell: (d) => <>{d.destination ?? "–"}{d.trackingRef && <span className="block text-soft">{d.trackingRef}</span>}</> },
    { key: "batches", head: "From batch", cell: (d) => d.batches },
    { key: "units", head: "Units", right: true, sort: (d) => d.units, cell: (d) => int(d.units) },
    { key: "ship", head: "Shipping", right: true, sort: (d) => Number(d.shippingTotal), cell: (d) => <><Money value={d.shippingTotal} /><span className="block text-soft"><Money value={d.shippingPerUnit} /> per unit</span></> },
    { key: "got", head: "Amazon received", sort: (d) => d.receivedUnits, cell: (d) => (d.confirmed ? <><Badge tone={d.receivedUnits === d.units ? "good" : "warn"}>{d.receivedUnits} of {d.units}</Badge><span className="block text-soft">{date(d.receivedDate)}</span></> : edit ? <Button className="-my-1 h-8" onClick={() => open("dispatch", { record: d, preset: { confirm: true } })}><PackageCheck />Confirm</Button> : <Badge tone="note">Not confirmed</Badge>) },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (d) => <RowMenu name={d.reference} path={`/dispatches/${d.id}`} body="The units go back to your location." onEdit={() => open("dispatch", { record: d })} /> },
  ];
  return (
    <>
      <PageHead title="Dispatches" note="Stock sent from your location to Amazon.">{edit && <Button variant="primary" onClick={() => open("dispatch")}><Plus />New dispatch</Button>}</PageHead>
      <Ready q={q}>{(rows) => <DataTable rows={rows} cols={cols} onRow={setView} search={(d) => [d.reference, d.destination, d.trackingRef, d.batches, ...d.lines.map((l) => l.sku)]} searchLabel="Search dispatches" actions={<ExportButton report="dispatches" />} empty={<Empty title="No dispatches yet" action={edit && <Button variant="primary" onClick={() => open("dispatch")}>New dispatch</Button>}>Send stock to Amazon, all at once or a part at a time.</Empty>} />}</Ready>
      {view && <Modal wide title={`Dispatch ${view.reference}`} note={`${date(view.dispatchDate)}${view.destination ? `, ${view.destination}` : ""}`} onClose={() => setView(null)}>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-soft"><th className="py-2 font-medium">Product</th><th className="py-2 pl-4 font-medium">Batch</th>{["Sent", "Received", "Purchase cost", "Shipping", "Cost at Amazon"].map((h) => <th key={h} className="py-2 pl-4 text-right font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>{view.lines.map((l) => <tr key={l.id} className="num border-b border-line/70"><td className="py-2"><Mono>{l.sku}</Mono></td><td className="pl-4">{l.batchReference}</td><td className="pl-4 text-right">{l.quantity}</td><td className="pl-4 text-right">{l.receivedQuantity ?? "Not yet"}</td><td className="pl-4 text-right"><Money value={l.unitAcquisition} /></td><td className="pl-4 text-right"><Money value={view.shippingPerUnit} /></td><td className="pl-4 text-right font-medium"><Money value={l.unitLanded} /></td></tr>)}</tbody></table></div>
        {view.notes && <p className="mt-3 text-sm">{view.notes}</p>}
      </Modal>}
    </>
  );
}
