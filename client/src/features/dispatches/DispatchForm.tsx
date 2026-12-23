import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Button, Empty, Input, Loading, Mono, Notice, NumberInput, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData } from "@/lib/data";
import { date, money, plural, today } from "@/lib/format";
import { amountOrBlank, day, show } from "@/lib/schemas";
import type { Dispatch, Purchase } from "@/lib/types";

const schema = z.object({ reference: z.string(), dispatchDate: day, destination: z.string(), trackingRef: z.string(), shippingTotal: amountOrBlank, receivedDate: z.string(), notes: z.string(),
  lines: z.array(z.object({ quantity: z.string().trim().regex(/^\d{0,6}$/, "Whole number"), received: z.string().trim().regex(/^\d{0,6}$/, "Whole number") })) });

interface Row { purchaseLineId: string; sku: string; name: string; batch: string; batchId: string; bought: string; available: number }

export default function DispatchForm(p: FormProps<Dispatch>) {
  const batches = useData<Purchase[]>("/purchases").data;
  const rows = useMemo(() => batches?.filter((b) => b.receivedDate || p.record?.lines.some((l) => b.lines.some((x) => x.id === l.purchaseLineId))).flatMap((b) => b.lines.map((l): Row => ({
    purchaseLineId: l.id, sku: l.sku, name: l.variantName, batch: b.reference, batchId: b.id, bought: b.purchaseDate, available: l.atOwn + (p.record?.lines.find((x) => x.purchaseLineId === l.id)?.quantity ?? 0) }))).filter((r) => r.available > 0).reverse(), [batches, p.record]);
  if (!rows) return <Modal title="Dispatch to Amazon" onClose={p.onClose}><Loading /></Modal>;
  if (!rows.length) return <Modal title="Dispatch to Amazon" onClose={p.onClose}><Empty title="Nothing at your location to send">Record a purchase and mark it as arrived first.</Empty></Modal>;
  return <Inner {...p} rows={rows} />;
}

function Inner({ record: d, preset, onClose, rows }: FormProps<Dispatch> & { rows: Row[] }) {
  const old = (r: Row) => d?.lines.find((l) => l.purchaseLineId === r.purchaseLineId);
  const confirming = Boolean(preset?.confirm);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: {
    reference: d?.reference ?? "", dispatchDate: d?.dispatchDate ?? today(), destination: d?.destination ?? "", trackingRef: d?.trackingRef ?? "", shippingTotal: show(d?.shippingTotal), receivedDate: d?.receivedDate ?? (confirming ? today() : ""), notes: d?.notes ?? "",
    lines: rows.map((r) => ({ quantity: old(r) ? String(old(r)!.quantity) : preset?.batchId === r.batchId ? String(r.available) : "", received: old(r) ? String(old(r)!.receivedQuantity ?? (confirming ? old(r)!.quantity : "")) : "" })) } });
  const { save, busy } = useSave(form, "/dispatches", d?.id, d ? "Dispatch updated" : "Dispatch recorded", onClose);
  const e = form.formState.errors;
  const w = form.watch();
  const qty = w.lines.reduce((a, l) => a + (Number(l.quantity) || 0), 0);
  const ship = Number(w.shippingTotal) || 0;
  const missing = d ? w.lines.reduce((a, l) => a + (l.received !== "" ? Math.max(0, Number(l.quantity) - Number(l.received)) : 0), 0) : 0;
  const submit = (v: z.infer<typeof schema>) => {
    let bad = false;
    v.lines.forEach((l, i) => {
      if (Number(l.quantity) > rows[i]!.available) { form.setError(`lines.${i}.quantity`, { message: `Only ${rows[i]!.available} here` }); bad = true; }
      if (l.received !== "" && Number(l.received) > Number(l.quantity)) { form.setError(`lines.${i}.received`, { message: "More than sent" }); bad = true; }
    });
    if (!qty) { form.setError("lines", { message: "Enter a quantity for at least one product." }); bad = true; }
    if (bad) return;
    return save({ ...v, lines: v.lines.map((l, i) => ({ purchaseLineId: rows[i]!.purchaseLineId, quantity: Number(l.quantity), receivedQuantity: l.received === "" ? null : Number(l.received) })).filter((l) => l.quantity > 0) });
  };
  return (
    <FormModal form={form} wide title={confirming ? `Confirm what Amazon received: ${d?.reference}` : d ? `Edit ${d.reference}` : "Dispatch to Amazon"} onClose={onClose} onSubmit={submit} busy={busy} submit={d ? "Save dispatch" : "Record dispatch"} aside={<span>{plural(qty, "unit")}</span>}>
      <Group title="Products to send" note="Send all or part of a batch. What you leave stays at your location at its original cost.">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left text-soft"><th className="py-2 font-medium">Product</th><th className="px-3 py-2 font-medium">Batch</th><th className="px-3 py-2 text-right font-medium">Available</th><th className="w-28 py-2 pl-3 text-right font-medium">Send</th>{d && <th className="w-32 py-2 pl-3 text-right font-medium">Amazon received</th>}<th className="w-16" /></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.purchaseLineId} className="border-b border-line/70 align-top">
              <td className="py-2.5"><Mono>{r.sku}</Mono><span className="block text-soft">{r.name}</span></td><td className="px-3 py-2.5 whitespace-nowrap">{r.batch}<span className="block text-soft">{date(r.bought)}</span></td><td className="num px-3 py-2.5 text-right">{r.available}</td>
              <td className="py-1.5 pl-3"><NumberInput inputMode="numeric" aria-label={`Send ${r.sku} from ${r.batch}`} aria-invalid={!!e.lines?.[i]?.quantity || undefined} placeholder="0" {...form.register(`lines.${i}.quantity`)} />{e.lines?.[i]?.quantity && <p role="alert" className="mt-1 text-right text-xs text-bad">{e.lines[i]!.quantity!.message}</p>}</td>
              {d && <td className="py-1.5 pl-3"><NumberInput inputMode="numeric" aria-label={`Amazon received ${r.sku} from ${r.batch}`} placeholder="Not yet" {...form.register(`lines.${i}.received`)} />{e.lines?.[i]?.received && <p role="alert" className="mt-1 text-right text-xs text-bad">{e.lines[i]!.received!.message}</p>}</td>}
              <td className="py-2 pl-2 text-right"><Button variant="link" onClick={() => form.setValue(`lines.${i}.quantity`, String(r.available), { shouldDirty: true })}>All</Button></td>
            </tr>
          ))}</tbody>
        </table></div>
        {(e.lines as any)?.message && <p role="alert" className="mt-2 text-sm text-bad">{(e.lines as any).message}</p>}
        {missing > 0 && <Notice tone="warn" className="mt-3">{plural(missing, "unit")} missing. They will be removed from stock and counted as a loss at cost. You can add a reimbursement claim for them.</Notice>}
      </Group>
      <Group title="Shipping" note={qty > 0 && ship > 0 ? <>{money(ship)} over {plural(qty, "unit")} adds <b className="text-ink">{money(ship / qty)}</b> to each unit sent.</> : "One total for this dispatch, shared over the units sent."}>
        <Grid cols={3}>
          <Field label="Dispatch date" error={e.dispatchDate?.message}><Input type="date" {...form.register("dispatchDate")} /></Field>
          <Field label="Total shipping cost" error={e.shippingTotal?.message}><NumberInput {...form.register("shippingTotal")} /></Field>
          <Field label="Amazon warehouse" optional><Input {...form.register("destination")} placeholder="BLR7, Bengaluru" /></Field>
          <Field label="Tracking or shipment ID" optional><Input {...form.register("trackingRef")} /></Field>
          <Field label="Dispatch ID" optional error={e.reference?.message} hint="Leave blank for the next number"><Input className="uppercase" {...form.register("reference")} placeholder="DSP-001" /></Field>
          {d && <Field label="Date Amazon confirmed" error={e.receivedDate?.message}><Input type="date" {...form.register("receivedDate")} /></Field>}
        </Grid>
      </Group>
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
