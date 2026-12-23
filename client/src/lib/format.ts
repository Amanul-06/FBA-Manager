/** Display only. Every figure that is stored or added up is calculated on the server. */
let currency = "INR";
export const setCurrency = (c: string) => { currency = c; };
type V = string | number | null | undefined;
const n = (v: V) => Number(v ?? 0);

export const money = (v: V, digits = 2) => {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n(v) || 0).replace("-", "−"); }
  catch { return n(v).toFixed(digits); }
};
export const moneyOrDash = (v: V) => (v === null || v === undefined ? "–" : money(v));
/** Short axis labels: 12K, 1.5L, 2Cr */
export const compact = (v: number) => {
  const a = Math.abs(v), s = v < 0 ? "−" : "";
  const t = (x: number) => String(Math.round(x * 10) / 10);
  return s + (a >= 1e7 ? `${t(a / 1e7)}Cr` : a >= 1e5 ? `${t(a / 1e5)}L` : a >= 1e4 ? `${t(a / 1e3)}K` : a.toLocaleString("en-IN", { maximumFractionDigits: 0 }));
};
export const int = (v: V) => n(v).toLocaleString("en-IN");
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", ...o });
const full = fmt({ day: "numeric", month: "short", year: "numeric" }), short = fmt({ day: "numeric", month: "short" }), mon = fmt({ month: "short", year: "2-digit" });
export const date = (d: string | null | undefined) => (d ? full.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "–");
export const shortDate = (d: string) => short.format(new Date(`${d.slice(0, 10)}T00:00:00Z`));
export const monthLabel = (d: string) => mon.format(new Date(`${d.slice(0, 7)}-01T00:00:00Z`));
export const dateTime = (d: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
export const addDays = (d: string, k: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
export const plural = (k: number, one: string, many = `${one}s`) => `${int(k)} ${k === 1 ? one : many}`;
