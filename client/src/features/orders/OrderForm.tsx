import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { errorAt, Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Button, Check, Input, Loading, NumberInput, Select, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { addDays, date, money, today } from "@/lib/format";
import { labelOf, ORDER_STATUSES } from "@/lib/labels";
import { amount, amountOrBlank, day, need, show, signedOrBlank, units } from "@/lib/schemas";
import type { Order, Product, Settings } from "@/lib/types";

const schema = z.object({
  amazonOrderId: need("Amazon Order ID"), orderDate: day, customerName: z.string(), paymentMode: z.string(), address: z.string(), pincode: z.string().trim().regex(/^(\d{6})?$/, "Pincode must be 6 digits"), state: z.string(),
  status: z.string(), shipFrom: z.string(), deliveryDate: z.string(), returnWindowEndOverride: z.string(), notes: z.string(),
  amazonAmountReceived: signedOrBlank, amazonShippingCost: amountOrBlank, shippingAlreadyDeducted: z.boolean(), taxPaidOverride: amountOrBlank,
  items: z.array(z.object({ id: z.string(), variantId: need("Product"), quantity: units, unitPrice: amount, actualFee: amountOrBlank, packagingCost: amountOrBlank, miscCost: amountOrBlank })).min(1),
}).refine((o) => o.status !== "DELIVERED" || o.deliveryDate, { path: ["deliveryDate"], message: "Enter the delivery date" });
const STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry"];

export default function OrderForm(p: FormProps<Order>) {
  const settings = useSettings();
  const products = useData<Product[]>("/products").data;
  if (!settings || !products) return <Modal title="Order" onClose={p.onClose}><Loading /></Modal>;
  return <Inner {...p} settings={settings} products={products} />;
}

function Inner({ record: o, onClose, settings, products }: FormProps<Order> & { settings: Settings; products: Product[] }) {
  const blank = { id: "", variantId: "", quantity: "1", unitPrice: "", actualFee: "", packagingCost: "", miscCost: "" };
  const form = useForm({ resolver: zodResolver(schema), defaultValues: {
    amazonOrderId: o?.amazonOrderId ?? "", orderDate: o?.orderDate ?? today(), customerName: o?.customerName ?? "", paymentMode: o?.paymentMode ?? "", address: o?.address ?? "", pincode: o?.pincode ?? "", state: o?.state ?? "",
    status: o?.status ?? "ORDERED", shipFrom: o?.shipFrom ?? "AMAZON", deliveryDate: o?.deliveryDate ?? "", returnWindowEndOverride: o?.returnWindowEndOverride ?? "", notes: o?.notes ?? "",
    amazonAmountReceived: show(o?.amazonAmountReceived), amazonShippingCost: show(o?.amazonShippingCost), shippingAlreadyDeducted: o?.shippingAlreadyDeducted ?? settings.shippingAlreadyDeductedDefault, taxPaidOverride: show(o?.taxPaidOverride),
    items: o?.items.map((i) => ({ id: i.id, variantId: i.variantId, quantity: String(i.quantity), unitPrice: show(i.unitPrice), actualFee: show(i.actualFee), packagingCost: show(i.packagingCost), miscCost: show(i.miscCost) })) ?? [blank] } });
  const lines = useFieldArray({ control: form.control, name: "items", keyName: "key" });
  const { save, busy } = useSave(form, "/orders", o?.id, o ? "Order updated" : "Order added", onClose);
  const e = form.formState.errors;
  const w = form.watch();
  const n = (x?: string) => Number(x) || 0;
  const all = products.flatMap((p) => p.variants);
  const listed = all.filter((v) => !v.archivedAt || o?.items.some((i) => i.variantId === v.id));
  /** Choosing a product fills in its price and packaging cost. */
  const fill = (i: number, id: string, q = n(w.items[i]?.quantity) || 1) => {
    const v = all.find((x) => x.id === id);
    if (!v) return;
    form.setValue(`items.${i}.unitPrice`, show(v.sellingPrice));
    form.setValue(`items.${i}.packagingCost`, show((Number(v.packagingCost) * q).toFixed(2)));
  };
  const total = w.items.reduce((a, i) => a + n(i.quantity) * n(i.unitPrice), 0);
  const gst = w.items.reduce((a, i) => { const r = Number(o?.items.find((x) => x.id === i.id && x.variantId === i.variantId)?.gstRate ?? all.find((v) => v.id === i.variantId)?.gstRate ?? 0); return a + (n(i.quantity) * n(i.unitPrice) * r) / (100 + r); }, 0);
  const paid = w.amazonAmountReceived !== "";
  const tax = w.taxPaidOverride !== "" ? n(w.taxPaidOverride) : o && !form.formState.dirtyFields.items ? Number(o.gstCalculated) : gst;
  const due = n(w.amazonAmountReceived) - (w.shippingAlreadyDeducted ? 0 : n(w.amazonShippingCost)) - tax;
  return (
    <FormModal form={form} wide title={o ? `Edit order ${o.amazonOrderId}` : "Add an order"} onClose={onClose} onSubmit={save} busy={busy} submit={o ? "Save order" : "Add order"} aside={<span>Order value <b className="num">{money(total)}</b></span>}>
      <Group title="Order">
        <Grid cols={3}>
          <Field label="Amazon Order ID" error={e.amazonOrderId?.message}><Input {...form.register("amazonOrderId")} placeholder="403-1234567-1234567" /></Field>
          <Field label="Order date" error={e.orderDate?.message}><Input type="date" {...form.register("orderDate")} /></Field>
          <Field label="Status"><Select {...form.register("status")}>{ORDER_STATUSES.map((s) => <option key={s} value={s}>{labelOf(s, settings)}</option>)}</Select></Field>
          {w.status === "DELIVERED" && <><Field label="Delivery date" error={e.deliveryDate?.message}><Input type="date" {...form.register("deliveryDate")} /></Field>
            <Field label="Return period ends" optional hint={w.deliveryDate ? `${date(addDays(w.deliveryDate, settings.returnWindowDays))} unless you change it` : `${settings.returnWindowDays} days after delivery`}><Input type="date" {...form.register("returnWindowEndOverride")} /></Field></>}
          <Field label="Shipped from"><Select {...form.register("shipFrom")}><option value="AMAZON">Amazon (FBA)</option><option value="OWN">My location</option></Select></Field>
        </Grid>
      </Group>
      <Group title="Products">
        <div className="space-y-4">
          {lines.fields.map((f, i) => {
            const v = all.find((x) => x.id === w.items[i]?.variantId);
            const q = n(w.items[i]?.quantity), price = n(w.items[i]?.unitPrice);
            const old = o?.items.find((x) => x.id === w.items[i]?.id && x.variantId === v?.id);
            const estimate = v ? q * ((price * Number(v.feePercent)) / 100 + Number(v.feeFixed)) : 0;
            const here = v ? (w.shipFrom === "OWN" ? v.own : v.amazon) + (old && o?.status !== "CANCELLED" ? old.quantity : 0) : 0;
            return (
              <div key={f.key} className="rounded-md border border-line p-3">
                <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_5.5rem_8rem_auto]">
                  <Field className="col-span-2 sm:col-span-1" label="Product" error={errorAt(e, `items.${i}.variantId`)} hint={v ? `${here} available ${w.shipFrom === "OWN" ? "at your location" : "at Amazon"}` : undefined}><Select {...form.register(`items.${i}.variantId`, { onChange: (x) => fill(i, x.target.value) })}><option value="">Choose</option>{listed.map((x) => <option key={x.id} value={x.id}>{x.sku}, {x.name}</option>)}</Select></Field>
                  <Field label="Quantity" error={errorAt(e, `items.${i}.quantity`)}><NumberInput inputMode="numeric" {...form.register(`items.${i}.quantity`, { onChange: (x) => { if (v) form.setValue(`items.${i}.packagingCost`, show((Number(v.packagingCost) * n(x.target.value)).toFixed(2))); } })} /></Field>
                  <Field label="Price per unit" error={errorAt(e, `items.${i}.unitPrice`)}><NumberInput {...form.register(`items.${i}.unitPrice`)} /></Field>
                  <Button variant="ghost" size="icon" className={`mt-7 max-sm:col-start-2 max-sm:mt-0 max-sm:justify-self-end ${lines.fields.length === 1 ? "max-sm:hidden" : ""}`} aria-label={`Remove product ${i + 1}`} disabled={lines.fields.length === 1} onClick={() => lines.remove(i)}><Trash2 /></Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Field className="max-sm:col-span-2" label="Actual Amazon fees" error={errorAt(e, `items.${i}.actualFee`)} hint={v ? (w.items[i]?.actualFee ? "Replaces the estimate" : `Blank uses the estimate, ${money(old ? old.estimatedFees : estimate)}`) : undefined}><NumberInput {...form.register(`items.${i}.actualFee`)} /></Field>
                  <Field label="Packaging cost" error={errorAt(e, `items.${i}.packagingCost`)}><NumberInput {...form.register(`items.${i}.packagingCost`)} /></Field>
                  <Field label="Other extra cost" error={errorAt(e, `items.${i}.miscCost`)}><NumberInput {...form.register(`items.${i}.miscCost`)} /></Field>
                </div>
              </div>
            );
          })}
        </div>
        <Button className="mt-3" onClick={() => lines.append(blank)}><Plus />Add another product</Button>
      </Group>
      <Group title="Customer">
        <Grid cols={3}>
          <Field label="Name" optional><Input {...form.register("customerName")} /></Field>
          <Field label="Payment mode" optional><Select {...form.register("paymentMode")}><option value="">Choose</option>{[...new Set([...settings.paymentModes, ...(o?.paymentMode ? [o.paymentMode] : [])])].map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Pincode" optional error={e.pincode?.message}><Input inputMode="numeric" maxLength={6} {...form.register("pincode")} /></Field>
          <Field label="Address" optional className="sm:col-span-2"><Textarea {...form.register("address")} /></Field>
          <Field label="State" optional><Input list="states" {...form.register("state")} /></Field>
          <datalist id="states">{STATES.map((s) => <option key={s} value={s} />)}</datalist>
        </Grid>
      </Group>
      <Group title="Amazon payment" note={paid ? <>{settings.uncleName} will owe you <b className="num text-ink">{money(due)}</b> for this order.</> : "Leave blank until Amazon pays. You can add this later."}>
        <Grid cols={3}>
          <Field label="Amount received from Amazon" error={e.amazonAmountReceived?.message}><NumberInput {...form.register("amazonAmountReceived")} /></Field>
          <Field label="Amazon delivery cost" error={e.amazonShippingCost?.message}><NumberInput {...form.register("amazonShippingCost")} /></Field>
          <Field label="Tax paid override" optional error={e.taxPaidOverride?.message} hint={`Blank uses GST of ${money(o && !form.formState.dirtyFields.items ? o.gstCalculated : gst)}`}><NumberInput {...form.register("taxPaidOverride")} /></Field>
        </Grid>
        <Check className="mt-3" label="Delivery already deducted" hint="Tick this if the amount above is what remained after Amazon took out delivery, so it isn't subtracted twice." {...form.register("shippingAlreadyDeducted")} />
      </Group>
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
