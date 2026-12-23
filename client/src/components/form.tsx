import { cloneElement, useId, type ReactElement, type ReactNode } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useChange } from "@/lib/data";
import { cn } from "@/lib/utils";
import { Button } from "./ui/basics";
import { Modal, useConfirm } from "./ui/overlays";

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, error, hint, children, className, optional }: { label: ReactNode; error?: string; hint?: ReactNode; children: ReactElement<any>; className?: string; optional?: boolean }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}{optional && <span className="font-normal text-soft"> (optional)</span>}</label>
      {cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-d` : undefined })}
      {(error || hint) && <p id={`${id}-d`} role={error ? "alert" : undefined} className={cn("mt-1 text-[0.85rem]", error ? "text-bad" : "text-soft")}>{error ?? hint}</p>}
    </div>
  );
}
export const Group = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <fieldset className="border-t border-line pt-4 pb-5 first:border-0 first:pt-0 last:pb-1"><legend className="float-left mb-3 w-full"><span className="font-semibold">{title}</span>{note && <span className="mt-0.5 block text-sm text-soft">{note}</span>}</legend><div className="clear-both">{children}</div></fieldset>
);
export const Grid = ({ children, cols = 2 }: { children: ReactNode; cols?: 2 | 3 | 4 }) => <div className={cn("grid gap-x-4 gap-y-3.5", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3", cols === 4 && "grid-cols-2 sm:grid-cols-4")}>{children}</div>;

/** Error for a path such as "items.0.quantity". */
export function errorAt(errors: any, path: string): string | undefined {
  const e = path.split(".").reduce((o, k) => o?.[k], errors);
  return e?.message ?? e?.root?.message;
}

/** Creates or updates a record, shows server errors next to their fields, and asks before saving a likely duplicate. */
export function useSave<F extends FieldValues>(form: UseFormReturn<F, any, any>, path: string, id: string | undefined, done: string, onClose: () => void) {
  const confirm = useConfirm();
  const change = useChange((body: unknown) => (id ? api.put(`${path}/${id}`, body) : api.post(path, body)));
  const save = async (body: any) => {
    try {
      await change.mutateAsync(body);
      toast.success(done);
      onClose();
    } catch (e) {
      const x = e as ApiError;
      if (x.code === "POSSIBLE_DUPLICATE" && (await confirm({ title: "This may already be counted", body: x.message, action: "Save as separate", danger: false }))) return save({ ...body, confirm: true });
      for (const [k, message] of Object.entries(x.fields ?? {})) form.setError(k as Path<F>, { type: "server", message });
    }
  };
  return { save, busy: change.isPending };
}

/** Standard form window: asks before throwing away changes. */
export function FormModal<F extends FieldValues>({ form, title, note, wide, onClose, onSubmit, busy, submit = "Save", children, aside }: {
  form: UseFormReturn<F, any, any>; title: string; note?: ReactNode; wide?: boolean; onClose: () => void; onSubmit: (v: any) => unknown; busy: boolean; submit?: string; children: ReactNode; aside?: ReactNode;
}) {
  const confirm = useConfirm();
  const id = useId();
  const dirty = form.formState.isDirty;
  const close = async () => { if (!dirty || (await confirm({ title: "Discard your changes?", body: "What you typed in this form will be lost.", action: "Discard" }))) onClose(); };
  return (
    <Modal title={title} note={note} wide={wide} onClose={() => void close()} footer={<>{aside && <div className="mr-auto text-sm">{aside}</div>}<Button onClick={() => void close()}>Cancel</Button><Button type="submit" form={id} variant="primary" busy={busy}>{submit}</Button></>}>
      <form id={id} noValidate onSubmit={form.handleSubmit(onSubmit, () => toast.error("Check the highlighted fields."))}>{children}</form>
    </Modal>
  );
}
