import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { errorAt, Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Button, Input, Notice, NumberInput, Select, Textarea } from "@/components/ui/basics";
import type { FormProps } from "@/features/Composer";
import { useData } from "@/lib/data";
import { money, today } from "@/lib/format";
import { amountOrBlank, day, need, show, unitCost, units } from "@/lib/schemas";
import type { Product, Purchase } from "@/lib/types";

const schema = z.object({
  reference: z.string(), purchaseDate: day, receivedDate: z.string(), supplierName: need("Supplier name"), supplierReference: z.string(), shippingTotal: amountOrBlank, dutiesTotal: amountOrBlank, gstInDuties: amountOrBlank, otherTotal: amountOrBlank, notes: z.string(),
  lines: z.array(z.object({ variantId: need("Product"), quantity: units, unitCost })).min(1),
}).refine((b) => new Set(b.lines.map((l) => l.variantId)).size === b.lines.length, { path: ["lines"], message: "Each product can appear only once in a batch" });

export default function PurchaseForm({ record: b, onClose }: FormProps<Purchase>) {
  const products = useData<Product[]>("/products").data ?? [];
  const form = useForm({ resolver: zodResolver(schema), defaultValues: {
    reference: b?.reference ?? "", purchaseDate: b?.purchaseDate ?? today(), receivedDate: b?.receivedDate ?? "", supplierName: b?.supplierName ?? "", supplierReference: b?.supplierReference ?? "",
    shippingTotal: show(b?.shippingTotal), dutiesTotal: show(b?.dutiesTotal), gstInDuties: show(b?.gstInDuties), otherTotal: show(b?.otherTotal), notes: b?.notes ?? "",
    lines: b?.lines.map((l) => ({ variantId: l.variantId, quantity: String(l.quantity), unitCost: show(l.unitCost) })) ?? [{ variantId: "", quantity: "", unitCost: "" }] } });
  const lines = useFieldArray({ control: form.control, name: "lines" });
  const { save, busy } = useSave(form, "/purchases", b?.id, b ? "Purchase updated" : "Purchase saved", onClose);
  const e = form.formState.errors;
  const w = form.watch();
  const n = (x?: string) => Number(x) || 0;
  const qty = w.lines.reduce((a, l) => a + n(l.quantity), 0);
  const shared = n(w.shippingTotal) + n(w.dutiesTotal) + n(w.otherTotal);
  const per = qty ? shared / qty : 0;
  const goods = w.lines.reduce((a, l) => a + n(l.quantity) * n(l.unitCost), 0);
  const listed = products.flatMap((p) => p.variants.filter((v) => !v.archivedAt || b?.lines.some((l) => l.variantId === v.id)));
  return (
    <FormModal form={form} wide title={b ? `Edit ${b.reference}` : "Add a purchase"} onClose={onClose} onSubmit={save} busy={busy} submit="Save purchase" aside={<span>Batch total <b className="num">{money(goods + shared)}</b></span>}>
      {b && b.dispatchedUnits > 0 && <Notice tone="warn" className="mb-4">Part of this batch is already dispatched. Correcting a cost here also corrects the profit on units already sold from it. For a new purchase, add a new batch.</Notice>}
      <Group title="Purchase">
        <Grid cols={3}>
          <Field label="Supplier" error={e.supplierName?.message}><Input {...form.register("supplierName")} /></Field>
          <Field label="Supplier reference" optional><Input {...form.register("supplierReference")} placeholder="Alibaba order no." /></Field>
          <Field label="Batch ID" optional error={e.reference?.message} hint="Leave blank for the next number"><Input {...form.register("reference")} className="uppercase" placeholder="ALI-001" /></Field>
          <Field label="Purchase date" error={e.purchaseDate?.message}><Input type="date" {...form.register("purchaseDate")} /></Field>
          <Field label="Arrived at my location" optional error={e.receivedDate?.message} hint="Stock is added on this date"><Input type="date" {...form.register("receivedDate")} /></Field>
        </Grid>
      </Group>
      <Group title="Products">
        <div className="space-y-2.5">
          {lines.fields.map((f, i) => (
            <div key={f.id} className="grid grid-cols-[1fr_auto] items-start gap-2 sm:grid-cols-[1fr_6rem_8rem_8.5rem_auto]">
              <Field label="Product" className="max-sm:col-span-1" error={errorAt(e, `lines.${i}.variantId`)}><Select {...form.register(`lines.${i}.variantId`)}><option value="">Choose</option>{listed.map((v) => <option key={v.id} value={v.id}>{v.sku}, {v.name}</option>)}</Select></Field>
              <Button variant="ghost" size="icon" className="mt-7 sm:order-last" aria-label={`Remove product ${i + 1}`} disabled={lines.fields.length === 1} onClick={() => lines.remove(i)}><Trash2 /></Button>
              <Field label="Quantity" error={errorAt(e, `lines.${i}.quantity`)}><NumberInput inputMode="numeric" {...form.register(`lines.${i}.quantity`)} /></Field>
              <Field label="Cost per unit" error={errorAt(e, `lines.${i}.unitCost`)}><NumberInput {...form.register(`lines.${i}.unitCost`)} /></Field>
              <div className="text-sm max-sm:hidden"><span className="mb-1.5 block font-medium">With shared cost</span><span className="num flex h-10 items-center">{money(n(w.lines[i]?.unitCost) + per)}</span></div>
            </div>
          ))}
        </div>
        {errorAt(e, "lines") && <p role="alert" className="mt-2 text-sm text-bad">{errorAt(e, "lines")}</p>}
        <Button className="mt-3" onClick={() => lines.append({ variantId: "", quantity: "", unitCost: "" })}><Plus />Add another product</Button>
      </Group>
      <Group title="Costs for the whole batch" note={qty > 0 && shared > 0 ? <>{money(shared)} over {qty} units adds <b className="text-ink">{money(per)}</b> to each unit.</> : "Enter one total for each. They are shared equally over every unit."}>
        <Grid cols={4}>
          <Field label="Alibaba shipping" error={e.shippingTotal?.message}><NumberInput {...form.register("shippingTotal")} /></Field>
          <Field label="Import duties" error={e.dutiesTotal?.message}><NumberInput {...form.register("dutiesTotal")} /></Field>
          <Field label="GST in duties" optional error={e.gstInDuties?.message} hint="For the Tax page. Not added again."><NumberInput {...form.register("gstInDuties")} /></Field>
          <Field label="Other costs" error={e.otherTotal?.message}><NumberInput {...form.register("otherTotal")} /></Field>
        </Grid>
      </Group>
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
