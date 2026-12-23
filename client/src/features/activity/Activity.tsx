import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, Empty, Input, PageHead, Ready, Select } from "@/components/ui/basics";
import { query } from "@/lib/api";
import { useData } from "@/lib/data";
import { dateTime } from "@/lib/format";
import type { Tone } from "@/lib/labels";
import type { ActivityRow } from "@/lib/types";

const TONE: Record<string, Tone> = { CREATED: "good", UPDATED: "note", DELETED: "bad", CANCELLED: "warn", ARCHIVED: "plain", RESTORED: "note" };
const TYPES = ["Product", "Variant", "Purchase", "Dispatch", "Adjustment", "Order", "Return", "Reimbursement", "Settlement", "Payment", "Expense", "Tax", "Settings", "Backup"];
const SKIP = new Set(["id", "createdAt", "updatedAt", "approvedAt"]);
const text = (v: unknown) => (v === null || v === undefined || v === "" ? "blank" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** What changed, field by field. */
function Changes({ r }: { r: ActivityRow }) {
  const a = (r.before ?? {}) as Record<string, unknown>, b = (r.after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !SKIP.has(k) && (r.before && r.after ? JSON.stringify(a[k]) !== JSON.stringify(b[k]) : true));
  if (!keys.length) return <p className="text-soft">No field values changed.</p>;
  return <dl className="space-y-1">{keys.map((k) => <div key={k} className="grid gap-x-3 sm:grid-cols-[11rem_1fr]"><dt className="text-soft">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd className="break-words">{r.before && r.after ? <><span className="text-soft line-through">{text(a[k])}</span> → {text(b[k])}</> : text((r.after ? b : a)[k])}</dd></div>)}</dl>;
}

export function Activity() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const data = useData<{ rows: ActivityRow[]; total: number; size: number }>(`/activity${query({ page: String(page), type, q })}`);
  return (
    <>
      <PageHead title="Activity" note="Every change, with what the record looked like before and after." />
      <div className="mb-3 flex flex-wrap gap-2"><Input type="search" aria-label="Search activity" placeholder="Search activity" className="h-9 sm:w-64" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /><Select aria-label="Type" className="h-9 w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All records</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select></div>
      <Ready q={data}>{(d) => <Card flush>{d.rows.length === 0 ? <Empty title="No activity found" /> : <ul className="divide-y divide-line text-sm">{d.rows.map((r) => (
        <li key={r.id}><details><summary className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 hover:bg-wash/60"><Badge icon={false} tone={TONE[r.action] ?? "plain"} className="w-20 justify-center">{r.action.charAt(0) + r.action.slice(1).toLowerCase()}</Badge><span className="min-w-0 flex-1">{r.summary}</span><span className="text-soft">{r.userName}, {dateTime(r.createdAt)}</span></summary><div className="border-t border-line bg-wash/50 px-4 py-3"><Changes r={r} /></div></details></li>))}</ul>}
        {d.total > d.size && <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm text-soft"><span>Page {page} of {Math.ceil(d.total / d.size)}</span><div className="flex gap-1"><Button size="icon" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></Button><Button size="icon" aria-label="Next page" disabled={page * d.size >= d.total} onClick={() => setPage(page + 1)}><ChevronRight /></Button></div></div>}
      </Card>}</Ready>
    </>
  );
}
