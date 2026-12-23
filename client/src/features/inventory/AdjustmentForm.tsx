import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, useSave } from "@/components/form";
import { Check, Input, Loading, Notice, NumberInput, Select, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData } from "@/lib/data";
import { money, today } from "@/lib/format";
import { day, need, units } from "@/lib/schemas";
import type { Dispatch, Inventory, Purchase } from "@/lib/types";

const REASONS = ["Damaged at my location", "Damaged at Amazon", "Lost", "Found", "Count correction", "Sample or gift", "Returned from Amazon", "Other"];
const schema = z.object({ date: day, kind: z.string(), layer: need("Stock"), quantity: units, reason: need("Reason"), notes: z.string(), allowNegative: z.boolean() });

export default function AdjustmentForm({ preset, onClose }: FormProps) {
  const inv = useData<Inventory>("/inventory").data;
  const batches = useData<Purchase[]>("/purchases").data;
  const dispatches = useData<Dispatch[]>("/dispatches").data;
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { date: today(), kind: "DECREASE", layer: preset?.layer ?? "", quantity: "1", reason: "", notes: "", allowNegative: false } });
  const { save, busy } = useSave(form, "/adjustments", undefined, "Stock adjusted", onClose);
  if (!inv || !batches || !dispatches) return <Modal title="Adjust stock" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  const have = new Map(inv.layers.map((l) => [l.key, l]));
  // Every place stock can sit, including ones that are empty now, so found units can be added back.
  const options = [
    ...batches.flatMap((b) => b.lines.map((l) => ({ key: `OWN|${l.id}|`, location: "OWN", label: `${l.sku}, ${b.reference}` }))),
    ...dispatches.flatMap((d) => d.lines.map((l) => ({ key: `AMAZON|${l.purchaseLineId}|${l.id}`, location: "AMAZON", label: `${l.sku}, ${l.batchReference}, ${d.reference}` }))),
  ].map((o) => ({ ...o, quantity: have.get(o.key)?.quantity ?? 0 })).filter((o) => (w.kind !== "RECALL" || o.location === "AMAZON") && (w.kind === "INCREASE" || o.quantity > 0 || w.allowNegative));
  const chosen = have.get(w.layer);
  const submit = (v: z.infer<typeof schema>) => { const [location, purchaseLineId, dispatchLineId] = v.layer.split("|"); return save({ ...v, location, purchaseLineId, dispatchLineId: dispatchLineId || null }); };
  const group = (loc: string, label: string) => { const xs = options.filter((o) => o.location === loc); return xs.length > 0 && <optgroup label={label}>{xs.map((o) => <option key={o.key} value={o.key}>{o.label} ({o.quantity} in stock)</option>)}</optgroup>; };
  return (
    <FormModal form={form} title="Adjust stock" note="Purchases, dispatches, orders and returns already update stock. Use this only for something else." onClose={onClose} onSubmit={submit} busy={busy} submit="Adjust stock">
      <Grid>
        <Field label="What happened"><Select {...form.register("kind", { onChange: () => form.setValue("layer", "") })}><option value="DECREASE">Remove units</option><option value="INCREASE">Add units</option><option value="RECALL">Bring back from Amazon</option></Select></Field>
        <Field label="Date" error={e.date?.message}><Input type="date" {...form.register("date")} /></Field>
        <Field label="Which stock" error={e.layer?.message as string | undefined} className="sm:col-span-2"><Select {...form.register("layer")}><option value="">Choose</option>{group("OWN", "At my location")}{group("AMAZON", "At Amazon")}</Select></Field>
        <Field label="Quantity" error={e.quantity?.message}><NumberInput inputMode="numeric" {...form.register("quantity")} /></Field>
        <Field label="Reason" error={e.reason?.message as string | undefined}><Select {...form.register("reason")}><option value="">Choose</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
        <Field label="Notes" optional className="sm:col-span-2"><Textarea {...form.register("notes")} /></Field>
      </Grid>
      {w.kind === "DECREASE" && <Check className="mt-4" label="Allow stock to go below zero" hint="Only when a count proves the records are wrong." {...form.register("allowNegative")} />}
      {w.kind !== "RECALL" && chosen && Number(w.quantity) > 0 && <Notice className="mt-4">{money(Number(chosen.unitCost) * Number(w.quantity))} at cost will be {w.kind === "DECREASE" ? "counted as a stock loss" : "taken off stock losses"} in profit and loss.</Notice>}
    </FormModal>
  );
}
