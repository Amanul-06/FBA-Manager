import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { orderOption, Picker } from "@/components/Picker";
import { Check, Input, Loading, Notice, NumberInput, Select, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { money, today } from "@/lib/format";
import { CONDITIONS, labelOf, RETURN_STATUSES } from "@/lib/labels";
import { amountOrBlank, day, need, show, units, unitsOrZero } from "@/lib/schemas";
import type { Order, Return } from "@/lib/types";

const schema = z.object({ reference: z.string(), orderId: need("Order"), orderItemId: need("Product"), returnDate: day, quantity: units, status: z.string(), receivedDate: z.string(), condition: z.string(), refundAmount: amountOrBlank, returnFees: amountOrBlank, stockApproved: z.boolean(), restockQuantity: unitsOrZero, restockLocation: z.enum(["OWN", "AMAZON"]), notes: z.string() });

export default function ReturnForm({ record: r, preset, onClose }: FormProps<Return>) {
  const orders = useData<Order[]>("/orders").data;
  const s = useSettings();
  const start = orders?.find((o) => o.id === (r?.orderId ?? preset?.orderId));
  const form = useForm({ resolver: zodResolver(schema), values: orders ? {
    reference: r?.reference ?? "", orderId: r?.orderId ?? preset?.orderId ?? "", orderItemId: r?.orderItemId ?? (start?.items.length === 1 ? start.items[0]!.id : ""), returnDate: r?.returnDate ?? today(), quantity: String(r?.quantity ?? 1), status: r?.status ?? "RETURN_REQUESTED",
    receivedDate: r?.receivedDate ?? "", condition: r?.condition ?? "UNDER_INSPECTION", refundAmount: show(r?.refundAmount), returnFees: show(r?.returnFees), stockApproved: r?.stockApproved ?? false, restockQuantity: String(r?.restockQuantity ?? 0), restockLocation: r?.restockLocation ?? "AMAZON", notes: r?.notes ?? "" } : undefined, resetOptions: { keepDirtyValues: true } });
  const { save, busy } = useSave(form, "/returns", r?.id, r ? "Return updated" : "Return recorded", onClose);
  if (!orders) return <Modal title="Return" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  const order = orders.find((o) => o.id === w.orderId);
  const item = order?.items.find((i) => i.id === w.orderItemId);
  const set = (k: any, v: any) => form.setValue(k, v, { shouldDirty: true });
  const never = w.status === "REFUNDED_NOT_RETURNED";
  const canArrive = ["RETURN_RECEIVED", "REFUND_PENDING", "REFUNDED"].includes(w.status);
  const arrived = canArrive && !!w.receivedDate;
  const fit = w.condition === "SELLABLE" || w.condition === "OPENED_USED";
  const value = item ? Number(item.unitPrice) * (Number(w.quantity) || 0) : 0;
  const submit = (v: z.infer<typeof schema>) => { const { orderId: _, ...body } = v; const back = arrived && fit && v.stockApproved; return save({ ...body, receivedDate: canArrive ? v.receivedDate : "", condition: arrived ? v.condition : null, stockApproved: back, restockQuantity: back ? v.restockQuantity : 0 }); };
  return (
    <FormModal form={form} title={r ? `Edit return ${r.reference}` : "Record a return"} onClose={onClose} onSubmit={submit} busy={busy} submit="Save return">
      <Group title="What came back">
        <Grid>
          <Field label="Order" className="sm:col-span-2" error={e.orderId?.message as string | undefined}><Picker disabled={!!r} placeholder="Type an order ID or customer" options={orders.filter((o) => o.status !== "CANCELLED").map(orderOption)} value={w.orderId} onChange={(id) => { set("orderId", id); const o = orders.find((x) => x.id === id); set("orderItemId", o?.items.length === 1 ? o.items[0]!.id : ""); set("restockLocation", o?.shipFrom ?? "AMAZON"); }} /></Field>
          <Field label="Product" error={e.orderItemId?.message}><Select disabled={!!r || !order} {...form.register("orderItemId")}><option value="">Choose</option>{order?.items.map((i) => <option key={i.id} value={i.id}>{i.sku}, {i.quantity} sold</option>)}</Select></Field>
          <Field label="Quantity" error={e.quantity?.message}><NumberInput inputMode="numeric" {...form.register("quantity")} /></Field>
          <Field label="Return date" error={e.returnDate?.message}><Input type="date" {...form.register("returnDate")} /></Field>
          <Field label="Status" error={e.status?.message}><Select {...form.register("status")}>{RETURN_STATUSES.map((x) => <option key={x} value={x}>{labelOf(x, s)}</option>)}</Select></Field>
        </Grid>
        {never && <Notice tone="warn" className="mt-3">The unit is gone, so its product number stays used. After saving, add one reimbursement claim for this order.</Notice>}
      </Group>
      {canArrive && <Group title="Inspection and stock" note="Stock goes up only after the product arrives, you inspect it, and you approve it here.">
        <Grid>
          <Field label="Product arrived on" optional={w.status !== "RETURN_RECEIVED"} error={e.receivedDate?.message}><Input type="date" {...form.register("receivedDate")} /></Field>
          <Field label="Condition" error={e.condition?.message}><Select disabled={!arrived} {...form.register("condition")}>{CONDITIONS.map((x) => <option key={x} value={x}>{labelOf(x, s)}</option>)}</Select></Field>
        </Grid>
        {arrived && fit && <><Check className="mt-3" label="Approve these units for resale" {...form.register("stockApproved", { onChange: (x) => { if (x.target.checked && w.restockQuantity === "0") set("restockQuantity", w.quantity); } })} />
          {w.stockApproved && <div className="mt-3"><Grid><Field label="Units back in stock" error={e.restockQuantity?.message}><NumberInput inputMode="numeric" {...form.register("restockQuantity")} /></Field><Field label="Where they are now" hint={w.restockLocation === "OWN" ? "The shipping already spent on them counts as a loss" : undefined}><Select disabled={order?.shipFrom === "OWN"} {...form.register("restockLocation")}><option value="AMAZON">Amazon</option><option value="OWN">My location</option></Select></Field></Grid></div>}</>}
        {arrived && !fit && w.condition !== "UNDER_INSPECTION" && <p className="mt-3 text-sm text-soft">Damaged or incomplete units do not go back into stock. Their cost counts as a loss.</p>}
      </Group>}
      {w.status !== "RETURN_REJECTED" && <Group title="Money">
        <Grid><Field label="Refund amount" error={e.refundAmount?.message} hint={value ? `Blank means the full ${money(value)}` : "Blank means the full price"}><NumberInput {...form.register("refundAmount")} /></Field><Field label="Return fees" error={e.returnFees?.message}><NumberInput {...form.register("returnFees")} /></Field></Grid>
      </Group>}
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
