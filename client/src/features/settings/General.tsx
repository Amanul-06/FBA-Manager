import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Field, Grid } from "@/components/form";
import { Button, Card, Input, NumberInput, Textarea } from "@/components/ui/basics";
import { api, type ApiError } from "@/lib/api";
import { useChange } from "@/lib/data";
import { amountOrBlank, need, rate, show, unitsOrZero } from "@/lib/schemas";
import type { Settings } from "@/lib/types";

const schema = z.object({ businessName: need("Business name"), uncleName: need("Name"), currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a 3-letter code, such as INR"), returnWindowDays: unitsOrZero, defaultGstRate: rate, defaultFeePercent: rate, defaultFeeFixed: amountOrBlank, expenseCategories: need("At least one category"), paymentModes: need("At least one mode") });
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
export function General({ s, owner }: { s: Settings; owner: boolean }) {
  const form = useForm({ resolver: zodResolver(schema), values: { businessName: s.businessName, uncleName: s.uncleName, currency: s.currency, returnWindowDays: String(s.returnWindowDays), defaultGstRate: show(s.defaultGstRate) || "0", defaultFeePercent: show(s.defaultFeePercent) || "0", defaultFeeFixed: show(s.defaultFeeFixed), expenseCategories: s.expenseCategories.join("\n"), paymentModes: s.paymentModes.join("\n") } });
  const save = useChange((b) => api.put("/settings", b), "Settings saved");
  const e = form.formState.errors;
  const submit = (v: z.infer<typeof schema>) => save.mutate({ ...v, currency: v.currency.toUpperCase(), expenseCategories: lines(v.expenseCategories), paymentModes: lines(v.paymentModes) }, { onError: (x: ApiError) => Object.entries(x.fields).forEach(([k, message]) => form.setError(k as any, { message })) });
  return (
    <form noValidate onSubmit={form.handleSubmit(submit)}><fieldset disabled={!owner} className="space-y-4">
      <Card title="Business"><Grid>
        <Field label="Business name" error={e.businessName?.message}><Input {...form.register("businessName")} /></Field>
        <Field label="Seller account holder" error={e.uncleName?.message} hint="Shown wherever the app says who owes you"><Input {...form.register("uncleName")} /></Field>
        <Field label="Currency" error={e.currency?.message} hint="Changes the symbol only. Amounts are not converted."><Input className="uppercase" maxLength={3} {...form.register("currency")} /></Field>
        <Field label="Return period, in days" error={e.returnWindowDays?.message} hint="Counted from the delivery date"><NumberInput inputMode="numeric" {...form.register("returnWindowDays")} /></Field>
      </Grid></Card>
      <Card title="Defaults for new products" note={<>Existing products keep their own values. Change those on the <Link to="/products" className="text-brand underline underline-offset-4">Products page</Link>.</>}><Grid cols={3}>
        <Field label="GST rate (%)" error={e.defaultGstRate?.message}><NumberInput {...form.register("defaultGstRate")} /></Field><Field label="Amazon fee (%)" error={e.defaultFeePercent?.message}><NumberInput {...form.register("defaultFeePercent")} /></Field><Field label="Fixed fee per unit" error={e.defaultFeeFixed?.message}><NumberInput {...form.register("defaultFeeFixed")} /></Field>
      </Grid></Card>
      <Card title="Lists" note="One per line"><Grid><Field label="Expense categories" error={e.expenseCategories?.message}><Textarea rows={7} {...form.register("expenseCategories")} /></Field><Field label="Payment modes" error={e.paymentModes?.message}><Textarea rows={7} {...form.register("paymentModes")} /></Field></Grid></Card>
      {owner && <Button type="submit" variant="primary" size="md" busy={save.isPending} disabled={!form.formState.isDirty}>Save settings</Button>}
    </fieldset></form>
  );
}
