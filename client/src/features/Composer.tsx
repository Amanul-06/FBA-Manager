import { createContext, lazy, Suspense, useCallback, useContext, useState, type ReactNode } from "react";

const FORMS = {
  product: lazy(() => import("./products/ProductForm")),
  variant: lazy(() => import("./products/VariantForm")),
  purchase: lazy(() => import("./purchases/PurchaseForm")),
  dispatch: lazy(() => import("./dispatches/DispatchForm")),
  adjustment: lazy(() => import("./inventory/AdjustmentForm")),
  order: lazy(() => import("./orders/OrderForm")),
  return: lazy(() => import("./returns/ReturnForm")),
  reimbursement: lazy(() => import("./reimbursements/ReimbursementForm")),
  settlement: lazy(() => import("./settlements/SettlementForm")),
  payment: lazy(() => import("./settlements/PaymentForm")),
  expense: lazy(() => import("./expenses/ExpenseForm")),
  tax: lazy(() => import("./tax/TaxForm")),
};
export type FormKind = keyof typeof FORMS;
/** `record` edits something that exists. `preset` fills in a new one. */
export interface FormProps<T = any> { record?: T; preset?: any; onClose: () => void }

const Ctx = createContext<(kind: FormKind, o?: { record?: any; preset?: any }) => void>(() => {});
export const useComposer = () => useContext(Ctx);

/** Every form opens from here, so any page (or the Add button) can open any form. */
export function ComposerProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<{ kind: FormKind; record?: any; preset?: any; n: number } | null>(null);
  const show = useCallback((kind: FormKind, o: { record?: any; preset?: any } = {}) => setOpen((p) => ({ kind, ...o, n: (p?.n ?? 0) + 1 })), []);
  const Form = open ? FORMS[open.kind] : null;
  return <Ctx.Provider value={show}>{children}{Form && open && <Suspense fallback={null}><Form key={open.n} record={open.record} preset={open.preset} onClose={() => setOpen(null)} /></Suspense>}</Ctx.Provider>;
}
