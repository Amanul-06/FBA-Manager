import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Field, FormModal, useSave } from "@/components/form";
import { Input, Textarea } from "@/components/ui/basics";
import type { FormProps } from "@/features/Composer";
import { need } from "@/lib/schemas";
import type { Product } from "@/lib/types";

const schema = z.object({ name: need("Product name"), description: z.string() });
export default function ProductForm({ record: p, onClose }: FormProps<Product>) {
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { name: p?.name ?? "", description: p?.description ?? "" } });
  const { save, busy } = useSave(form, "/products", p?.id, p ? "Product updated" : "Product added. Now add its variants.", onClose);
  const e = form.formState.errors;
  return (
    <FormModal form={form} title={p ? `Edit ${p.name}` : "Add a product"} note={p ? undefined : "A product groups its variants, such as sizes. Prices and SKUs go on each variant."} onClose={onClose} onSubmit={save} busy={busy}>
      <div className="space-y-4">
        <Field label="Product name" error={e.name?.message}><Input {...form.register("name")} placeholder="Magnetic Paper-Feel Screen Protector" /></Field>
        <Field label="Description" optional><Textarea {...form.register("description")} /></Field>
      </div>
    </FormModal>
  );
}
