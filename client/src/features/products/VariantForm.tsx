import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Input, NumberInput } from "@/components/ui/basics";
import type { FormProps } from "@/features/Composer";
import { useSettings } from "@/lib/data";
import { money } from "@/lib/format";
import { amountOrBlank, need, rate, show, unitsOrZero } from "@/lib/schemas";
import type { Variant } from "@/lib/types";

const schema = z.object({ name: need("Variant name"), sku: need("SKU"), sellingPrice: amountOrBlank, feePercent: rate, feeFixed: amountOrBlank, gstRate: rate, packagingCost: amountOrBlank, plannedQty: unitsOrZero, reorderLevel: unitsOrZero });

export default function VariantForm({ record: v, preset, onClose }: FormProps<Variant>) {
  const s = useSettings()!;
  const form = useForm({ resolver: zodResolver(schema), defaultValues: {
    name: v?.name ?? "", sku: v?.sku ?? "", sellingPrice: show(v?.sellingPrice), feePercent: show(v?.feePercent ?? s.defaultFeePercent) || "0", feeFixed: show(v?.feeFixed ?? s.defaultFeeFixed), gstRate: show(v?.gstRate ?? s.defaultGstRate) || "0",
    packagingCost: show(v?.packagingCost), plannedQty: String(v?.plannedQty ?? 0), reorderLevel: String(v?.reorderLevel ?? 0) } });
  const { save, busy } = useSave(form, v ? "/variants" : `/products/${preset?.productId}/variants`, v?.id, v ? "Variant updated" : "Variant added", onClose);
  const e = form.formState.errors;
  const [price, pct, fixed, gst] = form.watch(["sellingPrice", "feePercent", "feeFixed", "gstRate"]).map(Number) as [number, number, number, number];
  return (
    <FormModal form={form} title={v ? `Edit ${v.sku}` : "Add a variant"} onClose={onClose} onSubmit={save} busy={busy}>
      <Group title="Variant">
        <Grid>
          <Field label="Variant name" error={e.name?.message}><Input {...form.register("name")} placeholder="iPad Air 11-inch" /></Field>
          <Field label="SKU" error={e.sku?.message} hint="Must match the SKU on Amazon"><Input {...form.register("sku")} className="uppercase" placeholder="AIR-11" /></Field>
        </Grid>
      </Group>
      <Group title="Price and fees" note={v ? "Changes apply to new orders only. Past orders keep their own prices and rates." : undefined}>
        <Grid>
          <Field label="Selling price, with GST" error={e.sellingPrice?.message}><NumberInput {...form.register("sellingPrice")} /></Field>
          <Field label="GST rate (%)" error={e.gstRate?.message} hint={price > 0 ? `${money((price * gst) / (100 + gst) || 0)} of the price` : undefined}><NumberInput {...form.register("gstRate")} /></Field>
          <Field label="Estimated Amazon fee (%)" error={e.feePercent?.message}><NumberInput {...form.register("feePercent")} /></Field>
          <Field label="Plus fixed fee per unit" error={e.feeFixed?.message} hint={price > 0 ? `${money((price * pct) / 100 + (fixed || 0) || 0)} per unit in total` : undefined}><NumberInput {...form.register("feeFixed")} /></Field>
          <Field label="Packaging cost per unit" error={e.packagingCost?.message} hint="Filled in on new orders"><NumberInput {...form.register("packagingCost")} /></Field>
        </Grid>
      </Group>
      <Group title="Stock planning">
        <Grid>
          <Field label="Planned quantity" error={e.plannedQty?.message} hint="For your reference. It adds no stock."><NumberInput inputMode="numeric" {...form.register("plannedQty")} /></Field>
          <Field label="Warn me when stock falls to" error={e.reorderLevel?.message}><NumberInput inputMode="numeric" {...form.register("reorderLevel")} /></Field>
        </Grid>
      </Group>
    </FormModal>
  );
}
