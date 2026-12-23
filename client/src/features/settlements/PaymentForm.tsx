import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Button, Input, Loading, Money, Mono, NumberInput, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { date, money, today } from "@/lib/format";
import { amount, amountOrBlank, day, show } from "@/lib/schemas";
import type { Payment, SettlementData } from "@/lib/types";

const schema = z.object({ reference: z.string(), date: day, amount: amount.refine((v) => Number(v) > 0, "Enter the amount you received"), method: z.string(), notes: z.string(), match: z.record(z.string(), amountOrBlank) });

export default function PaymentForm({ record: p, preset, onClose }: FormProps<Payment>) {
  const data = useData<SettlementData>("/settlements").data;
  const s = useSettings();
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { reference: p?.reference ?? "", date: p?.date ?? today(), amount: show(p?.amount), method: p?.method ?? "UPI", notes: p?.notes ?? "", match: Object.fromEntries(p?.settlements.map((x) => [x.settlementId, show(x.amount)]) ?? []) as Record<string, string> } });
  const { save, busy } = useSave(form, "/payments", p?.id, p ? "Payment updated" : "Payment recorded", onClose);
  if (!data || !s) return <Modal title="Payment" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  // Work in paise so splitting never drifts.
  const paise = (x: string | number | undefined) => Math.round((Number(x) || 0) * 100);
  const own = (id: string) => paise(p?.settlements.find((x) => x.settlementId === id)?.amount);
  const open = data.settlements.map((x) => ({ ...x, left: paise(x.remaining) + own(x.id) })).filter((x) => x.left > 0).sort((a, b) => (a.date < b.date ? -1 : 1)).sort((a, b) => Number(b.id === preset?.settlementId) - Number(a.id === preset?.settlementId));
  const matched = open.reduce((a, x) => a + paise(w.match[x.id]), 0);
  const rest = paise(w.amount) - matched;
  const spread = () => { let left = paise(w.amount); for (const x of open) { const take = Math.min(left, x.left); form.setValue(`match.${x.id}`, take ? show((take / 100).toFixed(2)) : "", { shouldDirty: true }); left -= take; } };
  const submit = (v: z.infer<typeof schema>) => {
    if (rest < 0) return form.setError("amount", { message: `You matched ${money(-rest / 100)} more than the payment` });
    return save({ ...v, match: undefined, allocations: open.map((x) => ({ settlementId: x.id, amount: v.match[x.id] || "0" })).filter((a) => Number(a.amount) > 0) });
  };
  return (
    <FormModal form={form} title={p ? `Edit ${p.reference}` : `Payment from ${s.uncleName}`} onClose={onClose} onSubmit={submit} busy={busy} submit="Save payment" aside={w.amount ? <span className={rest < 0 ? "text-bad" : ""}>{rest < 0 ? "Over by" : "Not matched"} <b className="num">{money(Math.abs(rest) / 100)}</b></span> : undefined}>
      <Group title="Payment"><Grid>
        <Field label="Amount received" error={e.amount?.message}><NumberInput {...form.register("amount")} /></Field><Field label="Date" error={e.date?.message}><Input type="date" {...form.register("date")} /></Field>
        <Field label="Method" optional><Input list="methods" {...form.register("method")} /></Field><datalist id="methods">{["UPI", "Bank transfer", "Cash", "Cheque"].map((m) => <option key={m} value={m} />)}</datalist>
        <Field label="Reference" optional error={e.reference?.message} hint="Leave blank for the next number"><Input className="uppercase" placeholder="PAY-001" {...form.register("reference")} /></Field>
      </Grid></Group>
      <Group title="Which settlements does it pay?" note="It can cover several, or part of one. Anything you don't match stays as credit.">
        {open.length === 0 ? <p className="text-sm text-soft">No open settlements. The payment still lowers what {s.uncleName} owes you.</p> : <>
          <Button className="mb-3" disabled={!paise(w.amount)} onClick={spread}>Fill oldest first</Button>
          <ul className="divide-y divide-line rounded-md border border-line">{open.map((x) => <li key={x.id} className="flex items-center gap-3 px-3 py-2 text-sm"><span className="min-w-0 flex-1"><Mono>{x.reference}</Mono><span className="block text-soft">{date(x.date)}, <Money value={x.left / 100} /> open</span></span><Button variant="link" onClick={() => form.setValue(`match.${x.id}`, show((Math.min(x.left, Math.max(0, rest) + paise(w.match[x.id]) || x.left) / 100).toFixed(2)), { shouldDirty: true })}>Fill</Button><NumberInput aria-label={`Amount for ${x.reference}`} aria-invalid={!!(e.match as any)?.[x.id] || undefined} placeholder="0" className="w-28" {...form.register(`match.${x.id}`)} /></li>)}</ul></>}
        {(e as any).allocations && <p role="alert" className="mt-1.5 text-sm text-bad">{(e as any).allocations.message}</p>}
      </Group>
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
