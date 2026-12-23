import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { DateRange, type Range } from "@/components/DateRange";
import { RowMenu } from "@/components/RowMenu";
import { Button, Empty, Money, Mono, PageHead, Ready, Select, Status } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date } from "@/lib/format";
import { labelOf, RETURN_STATUSES } from "@/lib/labels";
import type { Return } from "@/lib/types";

export function Returns() {
  const q = useData<Return[]>("/returns");
  const open = useComposer();
  const edit = useCanEdit();
  const s = useSettings();
  const [status, setStatus] = useState("");
  const [range, setRange] = useState<Range>({ from: null, to: null });
  const cols: Col<Return>[] = [
    { key: "ref", head: "Return", sort: (r) => r.returnDate, cell: (r) => <><Mono>{r.reference}</Mono><span className="block text-soft">{date(r.returnDate)}</span></> },
    { key: "order", head: "Order", sort: (r) => r.amazonOrderId, cell: (r) => <><Link to={`/orders/${r.orderId}`} className="hover:underline"><Mono>{r.amazonOrderId}</Mono></Link>{r.customerName && <span className="block text-soft">{r.customerName}</span>}</> },
    { key: "sku", head: "Product", sort: (r) => r.sku, cell: (r) => <>{r.quantity} × <Mono>{r.sku}</Mono></> },
    { key: "status", head: "Status", sort: (r) => r.status, cell: (r) => <Status code={r.status} /> },
    { key: "arrived", head: "Arrived", sort: (r) => r.receivedDate, cell: (r) => date(r.receivedDate) },
    { key: "condition", head: "Condition", sort: (r) => r.condition, cell: (r) => <Status code={r.condition} /> },
    { key: "refund", head: "Refund", right: true, sort: (r) => Number(r.refundUsed), cell: (r) => (r.status.startsWith("REFUNDED") ? <Money value={r.refundUsed} /> : "–") },
    { key: "fees", head: "Return fees", right: true, sort: (r) => Number(r.returnFees), cell: (r) => <Money value={r.returnFees} /> },
    { key: "stock", head: "Back in stock", right: true, sort: (r) => r.restockQuantity, cell: (r) => (r.needsInspection && edit ? <Button className="-my-1 h-8" onClick={() => open("return", { record: r })}>Inspect</Button> : r.restockQuantity || "–") },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (r) => <RowMenu name={r.reference} path={`/returns/${r.id}`} body="The order's sales, stock and product number go back to how they were before this return." onEdit={() => open("return", { record: r })} /> },
  ];
  return (
    <>
      <PageHead title="Returns">{edit && <Button variant="primary" onClick={() => open("return")}><Plus />Record return</Button>}</PageHead>
      <Ready q={q}>{(all) => <DataTable rows={all.filter((r) => (!status || r.status === status) && (!range.from || r.returnDate >= range.from) && (!range.to || r.returnDate <= range.to))} cols={cols} onRow={edit ? (r) => open("return", { record: r }) : undefined} search={(r) => [r.reference, r.amazonOrderId, r.customerName, r.sku]} searchLabel="Search returns"
        filters={<><DateRange value={range} onChange={setRange} /><Select aria-label="Status" className="h-9 w-auto max-w-56" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{RETURN_STATUSES.map((x) => <option key={x} value={x}>{labelOf(x, s)}</option>)}</Select></>} actions={<ExportButton report="returns" params={{ ...range }} />}
        empty={all.length ? <Empty title="No returns match these filters" /> : <Empty title="No returns">Record one from here or from its order.</Empty>} />}</Ready>
    </>
  );
}
