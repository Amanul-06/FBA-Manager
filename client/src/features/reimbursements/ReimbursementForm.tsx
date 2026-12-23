import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { orderOption, Picker } from "@/components/Picker";
import { Check, Input, Loading, NumberInput, Select, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { today } from "@/lib/format";
import { CLAIM_STATUSES, labelOf } from "@/lib/labels";
import { amountOrBlank, day, need, show } from "@/lib/schemas";
import type { Order, Product, Reimbursement, Return, SettlementData } from "@/lib/types";

const schema = z.object({ reference: z.string(), kind: z.string(), orderId: z.string(), variantId: z.string(), claimDate: day, reason: need("Reason"), claimAmount: amountOrBlank, approvedAmount: amountOrBlank, amountReceived: amountOrBlank, receivedDate: z.string(), status: z.string(), includedInAmazonReceipt: z.boolean(), settlementId: z.string(), notes: z.string() })
  .superRefine((r, c) => {
    if (r.kind === "REFUNDED_NOT_RETURNED" && !r.orderId) c.addIssue({ code: "custom", path: ["orderId"], message: "Choose the order. These claims are made per order." });
    if (r.status === "RECEIVED" && !r.amountReceived) c.addIssue({ code: "custom", path: ["amountReceived"], message: "Enter the amount received" });
    if (r.status === "RECEIVED" && !r.receivedDate) c.addIssue({ code: "custom", path: ["receivedDate"], message: "Enter the date it was received" });
  });
const PER_ORDER = "Refunded, product not returned";

export default function ReimbursementForm({ record: r, preset, onClose }: FormProps<Reimbursement>) {
  const orders = useData<Order[]>("/orders").data;
  const returns = useData<Return[]>("/returns").data;
  const products = useData<Product[]>("/products").data ?? [];
  const settlements = useData<SettlementData>("/settlements").data?.settlements ?? [];
  const s = useSettings();
  const kind = r?.kind ?? preset?.kind ?? "REFUNDED_NOT_RETURNED";
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { reference: r?.reference ?? "", kind, orderId: r?.orderId ?? preset?.orderId ?? "", variantId: r?.variantId ?? "", claimDate: r?.claimDate ?? today(), reason: r?.reason ?? (kind === "REFUNDED_NOT_RETURNED" ? PER_ORDER : ""), claimAmount: show(r?.claimAmount), approvedAmount: show(r?.approvedAmount), amountReceived: show(r?.amountReceived), receivedDate: r?.receivedDate ?? "", status: r?.status ?? "CLAIMED", includedInAmazonReceipt: r?.includedInAmazonReceipt ?? false, settlementId: r?.settlementId ?? "", notes: r?.notes ?? "" } });
  const { save, busy } = useSave(form, "/reimbursements", r?.id, r ? "Reimbursement updated" : "Reimbursement saved", onClose);
  if (!orders || !returns) return <Modal title="Reimbursement" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  const perOrder = w.kind === "REFUNDED_NOT_RETURNED";
  const lost = new Set(returns.filter((x) => x.status === "REFUNDED_NOT_RETURNED").map((x) => x.orderId));
  const order = orders.find((o) => o.id === w.orderId);
  const variants = order ? order.items.map((i) => ({ id: i.variantId, sku: i.sku })) : products.flatMap((p) => p.variants.map((v) => ({ id: v.id, sku: v.sku })));
  return (
    <FormModal form={form} title={r ? `Edit ${r.reference}` : "Add a reimbursement"} onClose={onClose} onSubmit={save} busy={busy}>
      <Group title="Claim">
        <Grid>
          <Field label="What is it for" className="sm:col-span-2" hint={perOrder ? "One claim covers the whole order." : undefined}><Select {...form.register("kind", { onChange: (x) => { const per = x.target.value === "REFUNDED_NOT_RETURNED"; if (per && !lost.has(w.orderId)) form.setValue("orderId", ""); if (per && !w.reason) form.setValue("reason", PER_ORDER); if (!per && w.reason === PER_ORDER) form.setValue("reason", ""); if (per) form.setValue("variantId", ""); } })}><option value="REFUNDED_NOT_RETURNED">An order refunded but not returned</option><option value="LOST_OR_DAMAGED">Stock lost or damaged by Amazon</option><option value="OTHER">Something else</option></Select></Field>
          <Field label="Order" optional={!perOrder} className="sm:col-span-2" error={e.orderId?.message as string | undefined}><Picker placeholder="Type an order ID or customer" none={perOrder ? 'No order has a return marked "Refunded, product not returned"' : undefined} options={orders.filter((o) => !perOrder || lost.has(o.id)).map(orderOption)} value={w.orderId} onChange={(id) => { form.setValue("orderId", id, { shouldDirty: true }); form.setValue("variantId", ""); }} /></Field>
          {!perOrder && <Field label="SKU" optional className="sm:col-span-2"><Select {...form.register("variantId")}><option value="">{order ? "Whole order" : "Not linked to a product"}</option>{variants.map((v) => <option key={v.id} value={v.id}>{v.sku}</option>)}</Select></Field>}
          <Field label="Reason" className="sm:col-span-2" error={e.reason?.message as string | undefined}><Input {...form.register("reason")} /></Field>
          <Field label="Claim date" error={e.claimDate?.message}><Input type="date" {...form.register("claimDate")} /></Field>
          <Field label="Status"><Select {...form.register("status")}>{CLAIM_STATUSES.map((x) => <option key={x} value={x}>{labelOf(x, s)}</option>)}</Select></Field>
        </Grid>
      </Group>
      <Group title="Amounts" note="Only money you mark as received counts in profit.">
        <Grid><Field label="Claimed" error={e.claimAmount?.message}><NumberInput {...form.register("claimAmount")} /></Field><Field label="Approved" optional error={e.approvedAmount?.message}><NumberInput {...form.register("approvedAmount")} /></Field><Field label="Received" optional={w.status !== "RECEIVED"} error={e.amountReceived?.message}><NumberInput {...form.register("amountReceived")} /></Field><Field label="Received on" optional={w.status !== "RECEIVED"} error={e.receivedDate?.message}><Input type="date" {...form.register("receivedDate")} /></Field></Grid>
        <Check className="mt-4" label="Already part of an Amazon payment I entered" hint={`Tick this if the money is inside an order's or settlement's Amazon amount. It is never added to what ${s?.uncleName ?? "Uncle"} owes on its own.`} {...form.register("includedInAmazonReceipt")} />
        {w.includedInAmazonReceipt && <Field label="Which settlement" optional className="mt-3"><Select {...form.register("settlementId")}><option value="">Not sure</option>{settlements.map((x) => <option key={x.id} value={x.id}>{x.reference}, {x.date}</option>)}</Select></Field>}
      </Group>
      <Field label="Notes" optional><Textarea {...form.register("notes")} /></Field>
    </FormModal>
  );
}
