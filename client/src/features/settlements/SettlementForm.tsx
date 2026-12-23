import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, Group, useSave } from "@/components/form";
import { Button, Check, Input, Loading, Money, Mono, NumberInput, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { date, money, today } from "@/lib/format";
import { amountOrBlank, day, show, signedOrBlank } from "@/lib/schemas";
import type { Settlement, SettlementData, UnsettledOrder } from "@/lib/types";
import { cn } from "@/lib/utils";

const schema = z.object({ reference: z.string(), kind: z.enum(["ORDERS", "PERIOD"]), date: day, periodStart: z.string(), periodEnd: z.string(), amazonAmount: signedOrBlank, shippingCost: amountOrBlank, shippingAlreadyDeducted: z.boolean(), gst: amountOrBlank, taxPaidOverride: amountOrBlank, notes: z.string(), orderIds: z.array(z.string()) })
  .superRefine((s, c) => {
    if (s.kind === "ORDERS" && !s.orderIds.length) c.addIssue({ code: "custom", path: ["orderIds"], message: "Choose at least one order" });
    if (s.kind === "PERIOD" && !s.periodStart) c.addIssue({ code: "custom", path: ["periodStart"], message: "Choose a date" });
    if (s.kind === "PERIOD" && !s.periodEnd) c.addIssue({ code: "custom", path: ["periodEnd"], message: "Choose a date" });
  });

export default function SettlementForm({ record: r, preset, onClose }: FormProps<Settlement>) {
  const data = useData<SettlementData>("/settlements").data;
  const s = useSettings();
  const [q, setQ] = useState("");
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { reference: r?.reference ?? "", kind: r?.kind ?? ("ORDERS" as const), date: r?.date ?? today(), periodStart: r?.periodStart ?? "", periodEnd: r?.periodEnd ?? "", amazonAmount: show(r?.typedAmazonAmount), shippingCost: show(r?.typedShippingCost), shippingAlreadyDeducted: r?.shippingAlreadyDeducted ?? s?.shippingAlreadyDeductedDefault ?? false, gst: show(r?.typedGst), taxPaidOverride: show(r?.taxPaidOverride), notes: r?.notes ?? "", orderIds: r?.orderIds ?? preset?.orderIds ?? [] as string[] } });
  const { save, busy } = useSave(form, "/settlements", r?.id, r ? "Settlement updated" : "Settlement saved", onClose);
  if (!data || !s) return <Modal title="Settlement" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  const n = (x: string) => Number(x) || 0;
  const orders: UnsettledOrder[] = [...(r?.orders.map((o) => ({ ...o, status: "" })) ?? []), ...data.unsettledOrders].filter((o, i, a) => a.findIndex((x) => x.id === o.id) === i);
  const shown = orders.filter((o) => (w.kind === "PERIOD" || o.amazonAmountReceived !== null || w.orderIds.includes(o.id)) && `${o.amazonOrderId} ${o.customerName ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const picked = orders.filter((o) => w.orderIds.includes(o.id));
  const due = w.kind === "ORDERS" ? picked.reduce((a, o) => a + Number(o.due), 0) : w.amazonAmount === "" ? 0 : n(w.amazonAmount) - (w.shippingAlreadyDeducted ? 0 : n(w.shippingCost)) - (w.taxPaidOverride !== "" ? n(w.taxPaidOverride) : n(w.gst));
  const setIds = (ids: string[]) => form.setValue("orderIds", ids, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  const inPeriod = orders.filter((o) => w.periodStart && w.periodEnd && o.orderDate >= w.periodStart && o.orderDate <= w.periodEnd);
  return (
    <FormModal form={form} wide title={r ? `Edit ${r.reference}` : "Add a settlement"} note={`Works out what ${s.uncleName} owes you.`} onClose={onClose} onSubmit={save} busy={busy} submit="Save settlement" aside={<span>Due to me <b className="num">{money(due)}</b></span>}>
      <Group title="How did Amazon pay?">
        <div className="grid gap-2 sm:grid-cols-2">{([["ORDERS", "By order", "Totals come from the orders you choose"], ["PERIOD", "One payout for a period", "Type the totals from Amazon's statement"]] as const).map(([k, t, d]) => (
          <label key={k} className={cn("flex cursor-pointer gap-2.5 rounded-md border px-3.5 py-3 text-sm", w.kind === k ? "border-brand bg-brand-wash" : "border-line-strong hover:bg-wash")}><input type="radio" value={k} className="mt-0.5 accent-brand" {...form.register("kind")} /><span><b className="font-medium">{t}</b><span className="block text-soft">{d}</span></span></label>))}</div>
      </Group>
      {w.kind === "PERIOD" && <Group title="Statement" note="Amazon amount − delivery − GST = due to me">
        <Grid cols={3}>
          <Field label="Period from" error={e.periodStart?.message}><Input type="date" {...form.register("periodStart")} /></Field>
          <Field label="Period to" error={e.periodEnd?.message}><Input type="date" {...form.register("periodEnd")} /></Field>
          <Field label="Amount received from Amazon" error={e.amazonAmount?.message}><NumberInput {...form.register("amazonAmount")} /></Field>
          <Field label="Delivery cost" error={e.shippingCost?.message}><NumberInput {...form.register("shippingCost")} /></Field>
          <Field label="GST" error={e.gst?.message}><NumberInput {...form.register("gst")} /></Field>
          <Field label="Tax paid override" optional error={e.taxPaidOverride?.message} hint="Replaces GST"><NumberInput {...form.register("taxPaidOverride")} /></Field>
        </Grid>
        <Check className="mt-3" label="Delivery already deducted" hint="Tick this if Amazon took out delivery before paying, so it isn't subtracted twice." {...form.register("shippingAlreadyDeducted")} />
        <p className="mt-3 text-sm text-soft">These totals decide only what you are owed. Profit still comes from each order, so enter delivery and tax on the orders as well.</p>
      </Group>}
      <Group title={w.kind === "PERIOD" ? "Orders covered (optional)" : "Orders"} note={w.kind === "PERIOD" ? "Linking orders stops them from being counted as owed a second time." : "Only orders Amazon has paid, and that are not settled yet."}>
        <div className="mb-2 flex flex-wrap items-center gap-2"><Input type="search" aria-label="Search orders" placeholder="Search orders" className="h-9 sm:w-60" value={q} onChange={(x) => setQ(x.target.value)} />
          {w.kind === "PERIOD" && inPeriod.length > 0 && <Button onClick={() => setIds([...new Set([...w.orderIds, ...inPeriod.map((o) => o.id)])])}>Select {inPeriod.length} in this period</Button>}<span className="text-sm text-soft">{w.orderIds.length} selected</span></div>
        <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-md border border-line">
          {shown.map((o) => <li key={o.id}><label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-wash/60"><input type="checkbox" className="size-4 accent-brand" checked={w.orderIds.includes(o.id)} onChange={(x) => setIds(x.target.checked ? [...w.orderIds, o.id] : w.orderIds.filter((i: string) => i !== o.id))} /><span className="min-w-0 flex-1"><Mono>{o.amazonOrderId}</Mono><span className="block truncate text-soft">{date(o.orderDate)}{o.customerName && `, ${o.customerName}`}</span></span>{o.amazonAmountReceived === null ? <span className="text-soft">Not paid yet</span> : <span className="text-right"><Money value={o.due} /><span className="block text-soft">of <Money value={o.amazonAmountReceived} /></span></span>}</label></li>)}
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-soft">{w.kind === "ORDERS" ? "No paid, unsettled orders. Enter the Amazon payment on an order first." : "No unsettled orders."}</li>}
        </ul>
        {e.orderIds && <p role="alert" className="mt-1.5 text-sm text-bad">{(e.orderIds as any).message}</p>}
      </Group>
      <Group title="Details"><Grid cols={3}><Field label="Settlement date" error={e.date?.message}><Input type="date" {...form.register("date")} /></Field><Field label="Reference" optional error={e.reference?.message} hint="Leave blank for the next number"><Input className="uppercase" placeholder="SET-001" {...form.register("reference")} /></Field><Field label="Notes" optional className="sm:col-span-3"><Textarea {...form.register("notes")} /></Field></Grid></Group>
    </FormModal>
  );
}
