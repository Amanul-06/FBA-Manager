import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, Grid, useSave } from "@/components/form";
import { orderOption, Picker } from "@/components/Picker";
import { Check, Input, Loading, NumberInput, Select, Textarea } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import type { FormProps } from "@/features/Composer";
import { useData, useSettings } from "@/lib/data";
import { money, today } from "@/lib/format";
import { amount, amountOrBlank, day, need, show } from "@/lib/schemas";
import type { Expense, Order, Purchase } from "@/lib/types";

const schema = z.object({ date: day, category: need("Category"), description: need("Description"), orderId: z.string(), batchId: z.string(), amountBeforeGst: amount, gst: amountOrBlank, paidBy: z.string(), alreadyCounted: z.boolean(), notes: z.string() });
export default function ExpenseForm({ record: x, onClose }: FormProps<Expense>) {
  const s = useSettings();
  const orders = useData<Order[]>("/orders").data;
  const batches = useData<Purchase[]>("/purchases").data;
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { date: x?.date ?? today(), category: x?.category ?? "", description: x?.description ?? "", orderId: x?.orderId ?? "", batchId: x?.batchId ?? "", amountBeforeGst: show(x?.amountBeforeGst), gst: show(x?.gst), paidBy: x?.paidBy ?? "Me", alreadyCounted: x?.alreadyCounted ?? false, notes: x?.notes ?? "" } });
  const { save, busy } = useSave(form, "/expenses", x?.id, x ? "Expense updated" : "Expense added", onClose);
  if (!s || !orders || !batches) return <Modal title="Expense" onClose={onClose}><Loading /></Modal>;
  const e = form.formState.errors;
  const w = form.watch();
  return (
    <FormModal form={form} title={x ? "Edit expense" : "Add an expense"} note="For costs that are not already in a purchase, dispatch or order." onClose={onClose} onSubmit={save} busy={busy} aside={<span>Total paid <b className="num">{money((Number(w.amountBeforeGst) || 0) + (Number(w.gst) || 0))}</b></span>}>
      <Grid>
        <Field label="Date" error={e.date?.message}><Input type="date" {...form.register("date")} /></Field>
        <Field label="Category" error={e.category?.message}><Select {...form.register("category")}><option value="">Choose</option>{[...new Set([...s.expenseCategories, ...(x ? [x.category] : [])])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
        <Field label="Description" className="sm:col-span-2" error={e.description?.message}><Input {...form.register("description")} /></Field>
        <Field label="Amount before GST" error={e.amountBeforeGst?.message}><NumberInput {...form.register("amountBeforeGst")} /></Field>
        <Field label="GST" error={e.gst?.message}><NumberInput {...form.register("gst")} /></Field>
        <Field label="Paid by" optional><Input {...form.register("paidBy")} /></Field>
        <Field label="Related batch" optional><Select {...form.register("batchId")}><option value="">None</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.reference}</option>)}</Select></Field>
        <Field label="Related order" optional className="sm:col-span-2"><Picker placeholder="Type an order ID or customer" options={orders.map(orderOption)} value={w.orderId} onChange={(id) => form.setValue("orderId", id, { shouldDirty: true })} /></Field>
        <Field label="Notes" optional className="sm:col-span-2"><Textarea {...form.register("notes")} /></Field>
      </Grid>
      <Check className="mt-4" label="Already included in a purchase, dispatch or order" hint="Keeps this for your records and leaves it out of profit and loss." {...form.register("alreadyCounted")} />
    </FormModal>
  );
}
