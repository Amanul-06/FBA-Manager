import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { compact, int, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button, Card, Empty } from "./ui/basics";

/** Checked for colour-blind separation as a pair. Text never uses these colours. */
export const TEAL = "#008f88", ORANGE = "#f47230", LOSS = "#dc3c3d";
const GRID = "#e4e9e6", AXIS = "#b9c4bf", TICK = { fill: "#57645f", fontSize: 12 };

export interface Series { key: string; label: string; color: string }
type Row = Record<string, string | number>;
interface Props { title: string; note?: ReactNode; data: Row[]; x: string; xLabel: string; series: Series[]; unit: "money" | "count"; kind?: "bar" | "line" | "signed"; stacked?: boolean; horizontal?: boolean; className?: string }

function Tip({ active, payload, label, series, fmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-sm shadow-md">
      <p className="mb-1 font-medium">{label}</p>
      {series.map((s: Series) => <p key={s.key} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: s.color }} /><span className="text-soft">{s.label}</span><span className="num ml-auto pl-4 font-medium">{fmt(payload[0].payload[s.key])}</span></p>)}
    </div>
  );
}

/** A chart with a legend, hover details and a table view of the same numbers. */
export function ChartCard({ title, note, data, x, xLabel, series, unit, kind = "bar", stacked, horizontal, className }: Props) {
  const [table, setTable] = useState(false);
  const fmt = (v: number) => (unit === "money" ? money(v) : int(v));
  const empty = data.length === 0 || data.every((r) => series.every((s) => !Number(r[s.key])));
  const value = { tickFormatter: compact, tick: TICK, axisLine: false, tickLine: false, allowDecimals: unit === "money" };
  const names = { dataKey: x, tick: TICK, axisLine: { stroke: AXIS }, tickLine: false };
  const tip = <Tooltip cursor={kind === "line" ? { stroke: AXIS } : { fill: "#eef2f0" }} content={<Tip series={series} fmt={fmt} />} isAnimationActive={false} />;
  const margin = { top: 8, right: 8, bottom: 0, left: horizontal ? 4 : -6 };
  return (
    <Card title={title} note={note} className={cn("flex flex-col", className)} actions={!empty && <Button variant="ghost" className="h-8 text-soft" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</Button>}>
      {empty ? <Empty title="Nothing to show yet">This fills in as you add records for these dates.</Empty> : table ? (
        <div className="max-h-64 overflow-auto"><table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-soft"><th className="py-1.5 font-medium">{xLabel}</th>{series.map((s) => <th key={s.key} className="py-1.5 pl-3 text-right font-medium">{s.label}</th>)}</tr></thead>
          <tbody>{data.map((r, i) => <tr key={i} className="border-b border-line/60 last:border-0"><td className="py-1.5">{r[x]}</td>{series.map((s) => <td key={s.key} className="num py-1.5 pl-3 text-right">{fmt(Number(r[s.key]))}</td>)}</tr>)}</tbody>
        </table></div>
      ) : (
        <>
          {series.length > 1 && <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">{series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className={cn("w-3 rounded-sm", kind === "line" ? "h-0.5" : "h-3")} style={{ background: s.color }} />{s.label}</li>)}</ul>}
          <div className="h-60" role="img" aria-label={`${title}. Use "Show table" to read the numbers.`}>
            <ResponsiveContainer width="100%" height="100%">
              {kind === "line" ? (
                <LineChart data={data} margin={margin}>
                  <CartesianGrid vertical={false} stroke={GRID} /><XAxis {...names} minTickGap={24} /><YAxis {...value} width={58} />{tip}
                  {data.some((r) => series.some((s) => Number(r[s.key]) < 0)) && <ReferenceLine y={0} stroke={AXIS} />}
                  {series.map((s) => <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} type="linear" dot={data.length < 2 ? { r: 4, fill: s.color } : false} activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />)}
                </LineChart>
              ) : (
                <BarChart data={data} margin={margin} layout={horizontal ? "vertical" : "horizontal"} barCategoryGap="25%" barGap={2}>
                  <CartesianGrid vertical={!!horizontal} horizontal={!horizontal} stroke={GRID} />
                  {horizontal ? <><XAxis type="number" {...value} /><YAxis type="category" {...names} width={64} /></> : <><XAxis {...names} minTickGap={12} /><YAxis {...value} width={58} /></>}
                  {tip}{kind === "signed" && <ReferenceLine y={0} stroke={AXIS} />}
                  {series.map((s, i) => (
                    <Bar key={s.key} dataKey={s.key} fill={s.color} maxBarSize={24} stackId={stacked ? "a" : undefined} stroke={stacked ? "#fff" : undefined} strokeWidth={stacked ? 2 : 0} isAnimationActive={false}
                      radius={!stacked || i === series.length - 1 ? (horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0}>
                      {kind === "signed" && data.map((r, k) => <Cell key={k} fill={Number(r[s.key]) < 0 ? LOSS : s.color} />)}
                    </Bar>
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  );
}
