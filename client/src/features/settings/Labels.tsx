import { useState } from "react";
import { Button, Card, Input } from "@/components/ui/basics";
import { api } from "@/lib/api";
import { useChange } from "@/lib/data";
import { LABELS, RENAMABLE } from "@/lib/labels";
import type { Settings } from "@/lib/types";

/** Statuses drive stock and profit, so they can be renamed but not removed. */
export function Labels({ s, owner }: { s: Settings; owner: boolean }) {
  const [v, setV] = useState<Record<string, string>>(s.statusLabels);
  const save = useChange((b) => api.put("/settings", b), "Status names saved");
  return (
    <Card title="Status names" note="Rename any status. What it does to stock and profit stays the same.">
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">{RENAMABLE.map((c) => <label key={c} className="grid grid-cols-[1fr_1.2fr] items-center gap-3 text-sm"><span className="text-soft">{LABELS[c]![0]}</span><Input disabled={!owner} maxLength={60} className="h-9" placeholder={LABELS[c]![0]} value={v[c] ?? ""} onChange={(e) => setV({ ...v, [c]: e.target.value })} /></label>)}</div>
      {owner && <Button variant="primary" className="mt-4" busy={save.isPending} onClick={() => save.mutate({ statusLabels: Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim())) })}>Save names</Button>}
    </Card>
  );
}
