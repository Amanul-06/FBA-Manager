import { Check, X } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { Button, Input } from "./ui/basics";

export interface Option { id: string; label: string; detail?: string }
/** Type to find one record in a long list. Works with arrow keys and Enter. */
export function Picker({ options, value, onChange, placeholder, none = "Nothing found", disabled, id, ...aria }: { options: Option[]; value: string; onChange: (id: string) => void; placeholder?: string; none?: string; disabled?: boolean; id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useId();
  const chosen = options.find((o) => o.id === value);
  const s = q.toLowerCase().trim();
  const hits = options.filter((o) => !s || `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(s)).slice(0, 30);
  const pick = (o?: Option) => { if (!o) return; onChange(o.id); setQ(""); setOpen(false); };
  if (chosen) return (
    <div id={id} className="flex h-10 items-center gap-2 rounded-md border border-line-strong bg-wash/50 pr-1 pl-3 text-sm"><span className="min-w-0 flex-1 truncate"><b className="font-medium">{chosen.label}</b>{chosen.detail && <span className="text-soft"> {chosen.detail}</span>}</span>{!disabled && <Button variant="ghost" size="icon" className="size-8" aria-label="Choose another" onClick={() => onChange("")}><X /></Button>}</div>
  );
  return (
    <div className="relative">
      <Input {...aria} id={id} role="combobox" aria-expanded={open} aria-controls={list} aria-activedescendant={open && hits[at] ? `${list}-${at}` : undefined} autoComplete="off" disabled={disabled} placeholder={placeholder} value={q}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt(Math.min(at + 1, hits.length - 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(0, at - 1)); } else if (e.key === "Enter" && open) { e.preventDefault(); pick(hits[at]); } else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }} />
      {open && <ul id={list} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-lg">
        {hits.map((o, i) => <li key={o.id} id={`${list}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setAt(i)} className={cn("flex cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-sm", i === at && "bg-wash")}><span className="min-w-0 truncate"><b className="font-medium">{o.label}</b>{o.detail && <span className="text-soft"> {o.detail}</span>}</span>{o.id === value && <Check className="ml-auto size-4" />}</li>)}
        {hits.length === 0 && <li className="px-2.5 py-2 text-sm text-soft">{none}</li>}
      </ul>}
    </div>
  );
}
export const orderOption = (o: { id: string; amazonOrderId: string; orderDate: string; customerName: string | null }): Option => ({ id: o.id, label: o.amazonOrderId, detail: [o.customerName, o.orderDate].filter(Boolean).join(", ") });
