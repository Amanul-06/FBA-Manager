import { useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Button, Empty, Loading } from "./components/ui/basics";
import { Welcome } from "./features/auth/Welcome";
import { ComposerProvider } from "./features/Composer";
import { useData } from "./lib/data";
import { setCurrency } from "./lib/format";
import type { Settings as SettingsData, User } from "./lib/types";

const page = (load: () => Promise<Record<string, any>>, name: string) => lazy(async () => ({ default: (await load())[name] }));
const Dashboard = page(() => import("./features/dashboard/Dashboard"), "Dashboard");
const Products = page(() => import("./features/products/Products"), "Products");
const Purchases = page(() => import("./features/purchases/Purchases"), "Purchases");
const Dispatches = page(() => import("./features/dispatches/Dispatches"), "Dispatches");
const Inventory = page(() => import("./features/inventory/Inventory"), "Inventory");
const Orders = page(() => import("./features/orders/Orders"), "Orders");
const OrderDetail = page(() => import("./features/orders/OrderDetail"), "OrderDetail");
const Returns = page(() => import("./features/returns/Returns"), "Returns");
const Reimbursements = page(() => import("./features/reimbursements/Reimbursements"), "Reimbursements");
const Settlements = page(() => import("./features/settlements/Settlements"), "Settlements");
const Expenses = page(() => import("./features/expenses/Expenses"), "Expenses");
const Tax = page(() => import("./features/tax/Tax"), "Tax");
const ProfitLoss = page(() => import("./features/pnl/ProfitLoss"), "ProfitLoss");
const Reports = page(() => import("./features/reports/Reports"), "Reports");
const Activity = page(() => import("./features/activity/Activity"), "Activity");
const Settings = page(() => import("./features/settings/Settings"), "Settings");

export function App() {
  const qc = useQueryClient();
  const me = useData<User>("/auth/me");
  // Nothing else is asked for until someone is signed in.
  const settings = useData<SettingsData>(me.data && !me.error ? "/settings" : null).data;
  if (settings) setCurrency(settings.currency);
  useEffect(() => {
    const out = () => { qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "/auth/me" }); void qc.invalidateQueries({ queryKey: ["/auth/me"] }); };
    window.addEventListener("signed-out", out);
    return () => window.removeEventListener("signed-out", out);
  }, [qc]);

  if (me.error) {
    if (me.error.status === 401) return <Welcome />;
    return <main className="grid min-h-dvh place-items-center"><Empty title="The app can't reach its server" action={<Button variant="primary" onClick={() => me.refetch()}>Try again</Button>}>{me.error.message}</Empty></main>;
  }
  if (!me.data) return <main className="mx-auto max-w-5xl p-8"><Loading /></main>;
  return (
    <ComposerProvider>
      <Shell user={me.data}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="products" element={<Products />} />
            <Route path="purchases" element={<Purchases />} />
            <Route path="dispatches" element={<Dispatches />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/:id" element={<OrderDetail />} />
            <Route path="returns" element={<Returns />} />
            <Route path="reimbursements" element={<Reimbursements />} />
            <Route path="settlements" element={<Settlements />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="tax" element={<Tax />} />
            <Route path="profit-loss" element={<ProfitLoss />} />
            <Route path="reports" element={<Reports />} />
            <Route path="activity" element={<Activity />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </ComposerProvider>
  );
}
