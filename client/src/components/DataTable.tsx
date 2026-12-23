import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Download, Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { download, query } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button, Empty, Input } from "./ui/basics";
import { Menu } from "./ui/overlays";

export interface Col<T> { key: string; head: ReactNode; cell: (r: T) => ReactNode; sort?: (r: T) => string | number | null; right?: boolean; className?: string }

/** Export menu for one report, using the same filters as the screen. */
export function ExportButton({ report, params = {}, label = "Export" }: { report: string; params?: Record<string, string | null | undefined>; label?: string }) {
  const [busy, setBusy] = useState(false);
  const run = async (format: string) => { setBusy(true); try { await download(`/reports/${report}${query({ ...params, format })}`); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  return <Menu trigger={<Button busy={busy}><Download />{label}</Button>} items={[["xlsx", "Excel"], ["csv", "CSV"], ["pdf", "PDF"]].map(([f, l]) => ({ label: l, onSelect: () => void run(f!) }))} />;
}

export function DataTable<T extends { id: string }>({ rows, cols, search, searchLabel = "Search", filters, actions, onRow, empty, initialSort, pageSize = 25, foot }: {
  rows: T[]; cols: Col<T>[]; search?: (r: T) => (string | number | null | undefined)[]; searchLabel?: string; filters?: ReactNode; actions?: ReactNode; onRow?: (r: T) => void; empty: ReactNode;
  initialSort?: { key: string; desc: boolean }; pageSize?: number; foot?: (shown: T[]) => ReactNode;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    let out = s && search ? rows.filter((r) => search(r).some((x) => x !== null && x !== undefined && String(x).toLowerCase().includes(s))) : rows;
    const by = sort && cols.find((c) => c.key === sort.key)?.sort;
    if (by) out = [...out].sort((a, b) => {
      const x = by(a), y = by(b);
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return (x < y ? -1 : 1) * (sort!.desc ? -1 : 1);
    });
    return out;
  }, [rows, q, sort, cols, search]);
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * pageSize, (at + 1) * pageSize);

  return (
    <div className="rounded-lg border border-line bg-surface">
      {(search || filters || actions) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          {search && <div className="relative w-full sm:w-64"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft" aria-hidden /><Input type="search" aria-label={searchLabel} placeholder={searchLabel} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} className="h-9 pl-9" /></div>}
          {filters}
          {actions && <div className="flex gap-2 sm:ml-auto">{actions}</div>}
        </div>
      )}
      {rows.length === 0 ? empty : shown.length === 0 ? <Empty title="Nothing matches">Try a different search or filter.</Empty> : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-soft">
              {cols.map((c) => {
                const on = sort?.key === c.key;
                const Icon = on ? (sort.desc ? ArrowDown : ArrowUp) : ChevronsUpDown;
                return (
                  <th key={c.key} scope="col" aria-sort={on ? (sort.desc ? "descending" : "ascending") : undefined} className={cn("px-3 py-2.5 font-medium whitespace-nowrap first:pl-4 last:pr-4", c.right && "text-right")}>
                    {c.sort ? <button type="button" className={cn("inline-flex items-center gap-1 hover:text-ink", on && "text-ink")} onClick={() => setSort(on && sort.desc ? { key: c.key, desc: false } : { key: c.key, desc: !on })}>{c.head}<Icon className={cn("size-3.5", !on && "opacity-40")} aria-hidden /></button> : c.head}
                  </th>
                );
              })}
            </tr></thead>
            <tbody>{slice.map((r) => (
              <tr key={r.id} onClick={onRow ? (e) => { if (!(e.target as HTMLElement).closest("a,button,input,[role=menuitem]")) onRow(r); } : undefined} className={cn("border-b border-line/70 last:border-0", onRow && "cursor-pointer hover:bg-wash/60")}>
                {cols.map((c) => <td key={c.key} className={cn("min-w-28 px-3 py-2.5 align-top first:pl-4 last:pr-4", c.right && "num min-w-0 text-right whitespace-nowrap", c.className)}>{c.cell(r)}</td>)}
              </tr>
            ))}</tbody>
            {foot && <tfoot className="border-t border-line-strong font-medium">{foot(shown)}</tfoot>}
          </table>
        </div>
      )}
      {shown.length > pageSize && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm text-soft">
          <span className="num">{at * pageSize + 1}–{Math.min(shown.length, (at + 1) * pageSize)} of {shown.length}</span>
          <div className="flex gap-1"><Button size="icon" aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)}><ChevronLeft /></Button><Button size="icon" aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}><ChevronRight /></Button></div>
        </div>
      )}
    </div>
  );
}
