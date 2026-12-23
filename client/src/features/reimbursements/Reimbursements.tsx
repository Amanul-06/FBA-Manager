import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { DataTable, ExportButton, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Button, Empty, Money, Mono, PageHead, Ready, Select, Status } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date } from "@/lib/format";
import { CLAIM_STATUSES, labelOf } from "@/lib/labels";
import type { Reimbursement } from "@/lib/types";

const KIND: Record<string, string> = { REFUNDED_NOT_RETURNED: "Refunded, not returned", LOST_OR_DAMAGED: "Lost or damaged stock", OTHER: "Other" };
export function Reimbursements() {
  const q = useData<Reimbursement[]>("/reimbursements");
  const open = useComposer();
  const edit = useCanEdit();
  const s = useSettings();
  const [status, setStatus] = useState("");
  const [params, setParams] = useSearchParams();
  const claim = params.get("claim");
  useEffect(() => { if (claim && edit) { open("reimbursement", { preset: { orderId: claim, kind: "REFUNDED_NOT_RETURNED" } }); setParams({}, { replace: true }); } }, [claim, edit, open, setParams]);
  const cols: Col<Reimbursement>[] = [
    { key: "ref", head: "Claim", sort: (r) => r.claimDate, cell: (r) => <><Mono>{r.reference}</Mono><span className="block text-soft">{date(r.claimDate)}</span></> },
    { key: "kind", head: "For", sort: (r) => r.kind, cell: (r) => <>{KIND[r.kind]}<span className="block text-soft">{r.reason}</span></> },
    { key: "order", head: "Order or SKU", cell: (r) => <>{r.orderId && <Link className="block hover:underline" to={`/orders/${r.orderId}`}><Mono>{r.amazonOrderId}</Mono></Link>}{r.sku && <Mono>{r.sku}</Mono>}{!r.orderId && !r.sku && "–"}</> },
    { key: "claimed", head: "Claimed", right: true, sort: (r) => Number(r.claimAmount), cell: (r) => <Money value={r.claimAmount} /> },
    { key: "approved", head: "Approved", right: true, sort: (r) => Number(r.approvedAmount ?? 0), cell: (r) => <Money value={r.approvedAmount} /> },
    { key: "received", head: "Received", right: true, sort: (r) => Number(r.amountReceived ?? 0), cell: (r) => <><Money value={r.amountReceived} />{r.receivedDate && <span className="block text-soft">{date(r.receivedDate)}</span>}</> },
    { key: "status", head: "Status", sort: (r) => r.status, cell: (r) => <Status code={r.status} /> },
    { key: "in", head: "In Amazon payment", cell: (r) => (r.includedInAmazonReceipt ? `Yes${r.settlementReference ? `, ${r.settlementReference}` : ""}` : "No") },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (r) => <RowMenu name={r.reference} path={`/reimbursements/${r.id}`} onEdit={() => open("reimbursement", { record: r })} /> },
  ];
  return (
    <>
      <PageHead title="Reimbursements" note="Money Amazon pays back. For refunded orders that never came back, there is one claim per order.">{edit && <Button variant="primary" onClick={() => open("reimbursement")}><Plus />Add claim</Button>}</PageHead>
      <Ready q={q}>{(all) => <DataTable rows={all.filter((r) => !status || r.status === status)} cols={cols} onRow={edit ? (r) => open("reimbursement", { record: r }) : undefined} search={(r) => [r.reference, r.amazonOrderId, r.sku, r.reason]} searchLabel="Search claims" filters={<Select aria-label="Status" className="h-9 w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{CLAIM_STATUSES.map((x) => <option key={x} value={x}>{labelOf(x, s)}</option>)}</Select>} actions={<ExportButton report="reimbursements" />} empty={all.length ? <Empty title="No claims with this status" /> : <Empty title="No reimbursements yet">Add a claim when Amazon owes you for an order or for lost stock.</Empty>} />}</Ready>
    </>
  );
}
