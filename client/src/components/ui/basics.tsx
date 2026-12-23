import { cva, type VariantProps } from "class-variance-authority";
import { AlertTriangle, CheckCircle2, Circle, Info, Loader2, XCircle } from "lucide-react";
import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { useSettings } from "@/lib/data";
import { money } from "@/lib/format";
import { labelOf, toneOf, type Tone } from "@/lib/labels";
import { cn } from "@/lib/utils";

const button = cva("inline-flex shrink-0 items-center justify-center gap-2 rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0", {
  variants: {
    variant: {
      primary: "bg-brand text-white hover:bg-brand-dark",
      outline: "border border-line-strong bg-surface text-ink hover:bg-wash",
      ghost: "text-ink hover:bg-wash",
      danger: "bg-bad text-white hover:bg-[#8f1c16]",
      link: "h-auto! p-0! text-brand underline-offset-4 hover:underline",
    },
    size: { md: "h-10 px-4 text-sm", sm: "h-9 px-3 text-sm", icon: "size-9" },
  },
  defaultVariants: { variant: "outline", size: "sm" },
});
export const Button = forwardRef<HTMLButtonElement, ComponentProps<"button"> & VariantProps<typeof button> & { busy?: boolean }>(
  ({ className, variant, size, busy, children, type = "button", disabled, ...p }, ref) => (
    <button ref={ref} type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={cn(button({ variant, size }), className)} {...p}>
      {busy && <Loader2 className="animate-spin" aria-hidden />}{children}
    </button>
  ));
Button.displayName = "Button";

const control = "w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-soft/70 disabled:bg-wash disabled:text-soft aria-invalid:border-bad focus-visible:outline-offset-0";
export const Input = forwardRef<HTMLInputElement, ComponentProps<"input">>(({ className, ...p }, ref) => <input ref={ref} className={cn(control, "h-10", className)} {...p} />);
Input.displayName = "Input";
/** Right-aligned amount field that accepts decimals without rounding them. */
export const NumberInput = forwardRef<HTMLInputElement, ComponentProps<"input">>(({ className, ...p }, ref) => <Input ref={ref} inputMode="decimal" autoComplete="off" className={cn("num text-right", className)} {...p} />);
NumberInput.displayName = "NumberInput";
export const Select = forwardRef<HTMLSelectElement, ComponentProps<"select">>(({ className, ...p }, ref) => <select ref={ref} className={cn(control, "h-10 pr-8", className)} {...p} />);
Select.displayName = "Select";
export const Textarea = forwardRef<HTMLTextAreaElement, ComponentProps<"textarea">>(({ className, ...p }, ref) => <textarea ref={ref} rows={2} className={cn(control, "py-2", className)} {...p} />);
Textarea.displayName = "Textarea";
export const Check = forwardRef<HTMLInputElement, ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }>(({ label, hint, className, ...p }, ref) => (
  <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm", className)}>
    <input ref={ref} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" {...p} />
    <span>{label}{hint && <span className="mt-0.5 block text-soft">{hint}</span>}</span>
  </label>
));
Check.displayName = "Check";

const TONES: Record<Tone, [string, typeof Info]> = {
  good: ["bg-good-wash text-good", CheckCircle2], bad: ["bg-bad-wash text-bad", XCircle], warn: ["bg-warn-wash text-warn", AlertTriangle], note: ["bg-note-wash text-note", Info], plain: ["bg-wash text-soft", Circle],
};
export function Badge({ tone = "plain", icon = true, children, className }: { tone?: Tone; icon?: boolean; children: ReactNode; className?: string }) {
  const [cls, Icon] = TONES[tone];
  return <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[0.8rem] font-medium whitespace-nowrap", cls, className)}>{icon && <Icon className="size-3.5 shrink-0" aria-hidden />}{children}</span>;
}
export function Status({ code }: { code: string | null | undefined }) {
  const s = useSettings();
  return code ? <Badge tone={toneOf(code)}>{labelOf(code, s)}</Badge> : <span className="text-soft">–</span>;
}

/** Profit in green, loss in red, always with its sign so colour is never the only cue. */
export function Money({ value, signed, className }: { value: string | number | null | undefined; signed?: boolean; className?: string }) {
  if (value === null || value === undefined) return <span className="text-soft">–</span>;
  const x = Number(value);
  return <span className={cn("num whitespace-nowrap", signed && (x > 0 ? "text-good" : x < 0 ? "text-bad" : ""), className)}>{signed && x > 0 ? "+" : ""}{money(value)}</span>;
}
export const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-[0.86rem] whitespace-nowrap">{children}</span>;

export function Card({ title, note, actions, children, className, flush }: { title?: ReactNode; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-line bg-surface", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-3.5 pb-2 sm:px-5">
          <div>{title && <h2 className="text-[0.98rem] font-semibold">{title}</h2>}{note && <p className="mt-0.5 text-sm text-soft">{note}</p>}</div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={flush ? "" : cn("px-4 pb-4 sm:px-5", title || actions ? "pt-1" : "pt-4")}>{children}</div>
    </section>
  );
}
export function PageHead({ title, note, children }: { title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{note && <p className="mt-1 max-w-2xl text-sm text-soft">{note}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="mx-auto max-w-md px-6 py-12 text-center"><p className="font-medium">{title}</p>{children && <p className="mt-1 text-sm text-soft">{children}</p>}{action && <div className="mt-4 flex justify-center gap-2">{action}</div>}</div>;
}
export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-md bg-line/70", className)} />;
export function Loading() {
  return <div role="status" aria-label="Loading" className="space-y-4"><Skeleton className="h-9 w-56" /><Skeleton className="h-28" /><Skeleton className="h-80" /></div>;
}
export function Notice({ tone = "note", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  const [cls, Icon] = TONES[tone];
  return <div className={cn("flex items-start gap-2.5 rounded-md px-3.5 py-2.5 text-sm", cls, className)}><Icon className="mt-0.5 size-4 shrink-0" aria-hidden /><div className="min-w-0 text-ink">{children}</div></div>;
}
/** Shows loading and errors the same way on every page. */
export function Ready<T>({ q, children }: { q: { data?: T; error: Error | null; refetch: () => unknown }; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Card><Empty title="This page could not be loaded" action={<Button onClick={() => q.refetch()}>Try again</Button>}>{q.error.message}</Empty></Card>;
  return <Loading />;
}
/** Label and value pairs. */
export function Facts({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return <dl className={cn("divide-y divide-line text-sm", className)}>{items.map(([k, v], i) => <div key={i} className="flex items-baseline justify-between gap-4 py-2"><dt className="text-soft">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>;
}
