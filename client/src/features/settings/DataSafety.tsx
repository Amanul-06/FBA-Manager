import { DatabaseBackup, FileSpreadsheet, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Empty, Ready } from "@/components/ui/basics";
import { useConfirm } from "@/components/ui/overlays";
import { api, download } from "@/lib/api";
import { useChange, useData } from "@/lib/data";
import { dateTime, plural } from "@/lib/format";
import type { Dashboard, Snapshot } from "@/lib/types";

export function DataSafety() {
  const confirm = useConfirm();
  const snaps = useData<Snapshot[]>("/snapshots");
  const empty = useData<Dashboard>("/dashboard").data?.empty;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const get = async (path: string) => { setBusy(path); try { await download(path); } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); } };
  const upload = useChange(async (f: File) => { const b = new FormData(); b.set("confirm", "RESTORE"); b.set("file", await new Response(f.stream().pipeThrough(new CompressionStream("gzip"))).blob(), f.name); return api.post("/backup/restore", b); }, "Backup restored");
  const back = useChange((id: string) => api.post(`/snapshots/${id}/restore`, { confirm: "RESTORE" }), "Your data is back to that snapshot");
  const snap = useChange(() => api.post("/snapshots"), "Snapshot saved");
  const clear = useChange(() => api.post("/clear", { confirm: "DELETE" }), "All business data cleared");
  const demo = useChange(() => api.post("/demo"), "Sample data added");
  const sure = (from: string) => confirm({ title: "Replace all current data?", body: `Everything in the app will be replaced with ${from}. A snapshot of the current data is saved first, so you can come back.`, action: "Replace data", type: "RESTORE" });
  return (
    <div className="space-y-4">
      <Card title="Backup file" note="Keep a copy outside the app, for example in Google Drive. It holds all business records and no passwords.">
        <div className="flex flex-wrap gap-2"><Button variant="primary" busy={busy === "/backup"} onClick={() => void get("/backup")}><DatabaseBackup />Download backup</Button><Button busy={busy === "/export-all.xlsx"} onClick={() => void get("/export-all.xlsx")}><FileSpreadsheet />Export everything to Excel</Button>
          <input ref={input} type="file" accept=".json" className="sr-only" tabIndex={-1} aria-hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && (await sure(f.name))) upload.mutate(f); }} /><Button busy={upload.isPending} onClick={() => input.current?.click()}><Upload />Restore from file</Button></div>
      </Card>
      <Card title="Snapshots" note="Saved inside your database once a day, and before every import, restore or clear. The last 30 are kept." actions={<Button busy={snap.isPending} onClick={() => snap.mutate(undefined)}><Save />Save now</Button>}>
        <Ready q={snaps}>{(rows) => rows.length === 0 ? <Empty title="No snapshots yet" /> : <ul className="max-h-72 divide-y divide-line overflow-y-auto text-sm">{rows.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><b className="font-medium">{dateTime(s.createdAt)}</b><span className="block text-soft">{s.reason}, {plural(s.records, "record")}</span></span><Button busy={back.isPending && back.variables === s.id} onClick={async () => { if (await sure(`the snapshot from ${dateTime(s.createdAt)}`)) back.mutate(s.id); }}><RotateCcw />Restore</Button></li>)}</ul>}</Ready>
      </Card>
      <Card title="Start over" note="Clearing removes products, stock, orders and money records. Your login and settings stay.">
        <div className="flex flex-wrap gap-2">{empty && <Button busy={demo.isPending} onClick={() => demo.mutate(undefined)}>Add sample data</Button>}<Button className="text-bad" busy={clear.isPending} onClick={async () => { if (await confirm({ title: "Clear all business data?", body: "A snapshot is saved first, so you can undo this from the list above.", action: "Clear everything", type: "DELETE" })) clear.mutate(undefined); }}><Trash2 />Clear all data</Button></div>
      </Card>
    </div>
  );
}
