import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, useSave } from "@/components/form";
import { Input, NumberInput, Select, Textarea } from "@/components/ui/basics";
import type { FormProps } from "@/features/Composer";
import { useData } from "@/lib/data";
import { today } from "@/lib/format";
import { amountOrBlank, day, need, show, signedOrBlank } from "@/lib/schemas";
import type { Product, TaxRow } from "@/lib/types";

const schema = z.object({ date: day, type: need("Type"), referenceId: z.string(), variantId: z.string(), taxableValue: signedOrBlank, gstCollected: signedOrBlank, gstPaid: signedOrBlank, taxPaidOverride: amountOrBlank, notes: z.string() });
export default function TaxForm({ record: t, onClose }: FormProps<TaxRow>) {
  const variants = useData<Product[]>("/products").data?.flatMap((p) => p.variants) ?? [];
  const form = useForm({ resolver: zodResolver(schema), values: { date: t?.date ?? today(), type: t?.type ?? "Correction", referenceId: t?.reference ?? "", variantId: variants.find((v) => v.sku === t?.sku)?.id ?? "", taxableValue: show(t?.taxableValue), gstCollected: show(t?.gstCollected), gstPaid: show(t?.gstPaid), taxPaidOverride: show(t?.taxPaidOverride), notes: t?.notes ?? "" }, resetOptions: { keepDirtyValues: true } });
  const { save, busy } = useSave(form, "/tax", t?.id, t ? "Tax record updated" : "Tax record added", onClose);
  const e = form.formState.errors;
  return (
    <FormModal form={form} title={t ? "Edit tax record" : "Add a tax record"} note="Only for corrections. GST on orders, import duties and expenses is listed for you. This does not change profit or settlements." onClose={onClose} onSubmit={save} busy={busy}>
      <Grid>
        <Field label="Date" error={e.date?.message}><Input type="date" {...form.register("date")} /></Field>
        <Field label="Transaction type" error={e.type?.message}><Input list="taxtypes" {...form.register("type")} /></Field><datalist id="taxtypes">{["Correction", "TCS", "TDS", "Credit note", "Input tax"].map((x) => <option key={x} value={x} />)}</datalist>
        <Field label="Reference" optional><Input {...form.register("referenceId")} /></Field>
        <Field label="SKU" optional><Select {...form.register("variantId")}><option value="">None</option>{variants.map((v) => <option key={v.id} value={v.id}>{v.sku}</option>)}</Select></Field>
        <Field label="Taxable value" error={e.taxableValue?.message}><NumberInput {...form.register("taxableValue")} /></Field>
        <Field label="GST collected" error={e.gstCollected?.message} hint="Use a minus sign to reduce it"><NumberInput {...form.register("gstCollected")} /></Field>
        <Field label="GST paid / input tax" error={e.gstPaid?.message}><NumberInput {...form.register("gstPaid")} /></Field>
        <Field label="Tax paid override" optional error={e.taxPaidOverride?.message} hint="Replaces GST collected"><NumberInput {...form.register("taxPaidOverride")} /></Field>
        <Field label="Notes" optional className="sm:col-span-2"><Textarea {...form.register("notes")} /></Field>
      </Grid>
    </FormModal>
  );
}
