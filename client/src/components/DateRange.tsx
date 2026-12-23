import { useState } from "react";
import { addDays, today } from "@/lib/format";
import { Input, Select } from "./ui/basics";

export interface Range { from: string | null; to: string | null }
/** The Indian financial year starts on 1 April. */
const fy = (d: string) => (Number(d.slice(5, 7)) >= 4 ? Number(d.slice(0, 4)) : Number(d.slice(0, 4)) - 1);
const PRESETS: Record<string, [string, () => Range]> = {
  all: ["All dates", () => ({ from: null, to: null })],
  d7: ["Last 7 days", () => ({ from: addDays(today(), -6), to: today() })],
  d30: ["Last 30 days", () => ({ from: addDays(today(), -29), to: today() })],
  d90: ["Last 90 days", () => ({ from: addDays(today(), -89), to: today() })],
  month: ["This month", () => ({ from: `${today().slice(0, 7)}-01`, to: today() })],
  last: ["Last month", () => { const to = addDays(`${today().slice(0, 7)}-01`, -1); return { from: `${to.slice(0, 7)}-01`, to }; }],
  fy: ["This financial year", () => ({ from: `${fy(today())}-04-01`, to: today() })],
  custom: ["Custom dates", () => ({ from: null, to: null })],
};
export function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const [preset, setPreset] = useState("all");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Dates" className="h-9 w-auto" value={preset} onChange={(e) => { setPreset(e.target.value); if (e.target.value !== "custom") onChange(PRESETS[e.target.value]![1]()); }}>{Object.entries(PRESETS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select>
      {preset === "custom" && <><Input type="date" aria-label="From" className="h-9 w-auto" value={value.from ?? ""} max={value.to ?? undefined} onChange={(e) => onChange({ ...value, from: e.target.value || null })} /><span className="text-sm text-soft">to</span><Input type="date" aria-label="To" className="h-9 w-auto" value={value.to ?? ""} min={value.from ?? undefined} onChange={(e) => onChange({ ...value, to: e.target.value || null })} /></>}
    </div>
  );
}
