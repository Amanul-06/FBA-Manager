import { PackageCheck, Plus, Truck } from "lucide-react";
import { useState } from "react";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Empty, Facts, Money, Mono, PageHead, Ready } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { api } from "@/lib/api";
import { useCanEdit, useChange, useData } from "@/lib/data";
import { date, int, today } from "@/lib/format";
import type { Purchase } from "@/lib/types";

function Detail({ b, onClose }: { b: Purchase; onClose: () => void }) {
  return (
    <Modal wide title={`Purchase ${b.reference}`} note={`${b.supplierName}, ${date(b.purchaseDate)}`} onClose={onClose}>
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-soft"><th className="py-2 font-medium">Product</th>{["Bought", "Unit cost", "Shared", "Total per unit", "Line total", "Here", "Sent"].map((h) => <th key={h} className="py-2 pl-4 text-right font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody>{b.lines.map((l) => <tr key={l.id} className="num border-b border-line/70"><td className="py-2"><Mono>{l.sku}</Mono></td><td className="pl-4 text-right">{l.quantity}</td><td className="pl-4 text-right"><Money value={l.unitCost} /></td><td className="pl-4 text-right"><Money value={l.sharedPerUnit} /></td><td className="pl-4 text-right font-medium"><Money value={l.unitAcquisition} /></td><td className="pl-4 text-right"><Money value={l.lineCost} /></td><td className="pl-4 text-right">{l.atOwn}</td><td className="pl-4 text-right">{l.dispatched}</td></tr>)}</tbody>
      </table></div>
      <Facts className="mt-3 sm:w-80" items={[["Alibaba shipping", <><Money value={b.shippingTotal} /> <span className="font-normal text-soft">(<Money value={b.shippingPerUnit} /> each)</span></>], ["Import duties", <><Money value={b.dutiesTotal} /> <span className="font-normal text-soft">(<Money value={b.dutyPerUnit} /> each)</span></>], ["Other costs", <Money value={b.otherTotal} />], ["Batch total", <Money value={b.totalCost} />]]} />
      {b.notes && <p className="mt-3 text-sm">{b.notes}</p>}
    </Modal>
  );
}

export function Purchases() {
  const q = useData<Purchase[]>("/purchases");
  const open = useComposer();
  const edit = useCanEdit();
  const [view, setView] = useState<Purchase | null>(null);
  const arrive = useChange((b: Purchase) => api.put(`/purchases/${b.id}`, { ...b, receivedDate: today() }), "Stock added at your location");
  const cols: Col<Purchase>[] = [
    { key: "ref", head: "Batch", sort: (b) => b.reference, cell: (b) => <Mono>{b.reference}</Mono> },
    { key: "date", head: "Purchased", sort: (b) => b.purchaseDate, cell: (b) => date(b.purchaseDate) },
    { key: "supplier", head: "Supplier", sort: (b) => b.supplierName, cell: (b) => <>{b.supplierName}{b.supplierReference && <span className="block text-soft">{b.supplierReference}</span>}</> },
    { key: "arrived", head: "Arrival", sort: (b) => b.receivedDate, cell: (b) => (b.receivedDate ? date(b.receivedDate) : edit ? <Button className="-my-1 h-8" busy={arrive.isPending && arrive.variables?.id === b.id} onClick={() => arrive.mutate(b)}><PackageCheck />Mark arrived today</Button> : <Badge tone="note">On the way</Badge>) },
    { key: "units", head: "Units", right: true, sort: (b) => b.units, cell: (b) => <>{int(b.units)}<span className="block text-soft">{b.ownUnits} still here</span></> },
    { key: "goods", head: "Product cost", right: true, sort: (b) => Number(b.productCost), cell: (b) => <Money value={b.productCost} /> },
    { key: "shared", head: "Shipping, duty, other", right: true, sort: (b) => Number(b.sharedTotal), cell: (b) => <Money value={b.sharedTotal} /> },
    { key: "total", head: "Total", right: true, sort: (b) => Number(b.totalCost), cell: (b) => <b className="font-medium"><Money value={b.totalCost} /></b> },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (b) => <RowMenu name={b.reference} path={`/purchases/${b.id}`} onEdit={() => open("purchase", { record: b })} extra={[b.ownUnits > 0 && { label: "Send to Amazon", icon: <Truck />, onSelect: () => open("dispatch", { preset: { batchId: b.id } }) }]} /> },
  ];
  return (
    <>
      <PageHead title="Purchases" note="Each Alibaba order is its own batch with its own cost per unit.">{edit && <Button variant="primary" onClick={() => open("purchase")}><Plus />Add purchase</Button>}</PageHead>
      <Ready q={q}>{(rows) => <DataTable rows={rows} cols={cols} onRow={setView} search={(b) => [b.reference, b.supplierName, b.supplierReference, ...b.lines.map((l) => l.sku)]} searchLabel="Search batch, supplier or SKU" actions={<ExportButton report="purchases" />} empty={<Empty title="No purchases yet" action={edit && <Button variant="primary" onClick={() => open("purchase")}>Add a purchase</Button>}>Record what you bought, and shipping and duty are shared over the units for you.</Empty>} />}</Ready>
      {view && <Detail b={view} onClose={() => setView(null)} />}
    </>
  );
}
