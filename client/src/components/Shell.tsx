import { Activity, BadgeIndianRupee, Boxes, ChartNoAxesCombined, CircleUserRound, FileSpreadsheet, HandCoins, LayoutDashboard, LogOut, Menu as MenuIcon, Package, PackageOpen, Percent, Plus, ReceiptText, RotateCcw, Search, Settings, ShoppingCart, Truck, WalletCards, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useComposer, type FormKind } from "@/features/Composer";
import { api } from "@/lib/api";
import { useData, useSettings } from "@/lib/data";
import type { User } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button, Input } from "./ui/basics";
import { Menu, Modal } from "./ui/overlays";

const NAV: { title: string; links: [string, string, typeof Package][] }[] = [
  { title: "", links: [["/", "Dashboard", LayoutDashboard]] },
  { title: "Selling", links: [["/orders", "Orders", ShoppingCart], ["/returns", "Returns", RotateCcw], ["/reimbursements", "Reimbursements", BadgeIndianRupee]] },
  { title: "Stock", links: [["/products", "Products", Package], ["/purchases", "Purchases", PackageOpen], ["/dispatches", "Dispatches", Truck], ["/inventory", "Inventory", Boxes]] },
  { title: "Money", links: [["/settlements", "Settlements", HandCoins], ["/expenses", "Expenses", WalletCards], ["/tax", "Tax", Percent], ["/profit-loss", "Profit & loss", ChartNoAxesCombined]] },
  { title: "Records", links: [["/reports", "Reports & import", FileSpreadsheet], ["/activity", "Activity", Activity], ["/settings", "Settings", Settings]] },
];

function Nav({ onGo }: { onGo?: () => void }) {
  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
      {NAV.map((g) => (
        <div key={g.title} className="mt-4 first:mt-0">
          {g.title && <p className="mb-1 px-3 text-[0.8rem] text-[#9dbab6]">{g.title}</p>}
          {g.links.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === "/"} onClick={onGo} className={({ isActive }) => cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm text-[#d5e4e1] hover:bg-white/7 focus-visible:outline-white", isActive && "bg-white/14 font-medium text-white")}>
              <Icon className="size-4.5 shrink-0" aria-hidden />{label}
            </NavLink>
          ))}
        </div>
      ))}
    </nav>
  );
}

interface Hit { type: string; title: string; detail: string; link: string }
function SearchBox({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [at, setAt] = useState(0);
  const go = useNavigate();
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setAt(0); }, 180); return () => clearTimeout(t); }, [q]);
  const { data = [], isFetching } = useData<Hit[]>(term ? `/search?q=${encodeURIComponent(term)}` : null);
  const pick = (h?: Hit) => { if (h) { go(h.link); onClose(); } };
  return (
    <Modal title="Find anything" onClose={onClose}>
      <Input autoFocus type="search" aria-label="Search" placeholder="Order ID, customer, SKU, batch, or product number" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setAt(Math.min(at + 1, data.length - 1)); } if (e.key === "ArrowUp") { e.preventDefault(); setAt(Math.max(at - 1, 0)); } if (e.key === "Enter") pick(data[at]); }} />
      <ul className="mt-3 min-h-40">
        {data.map((h, i) => <li key={i}><button type="button" onMouseEnter={() => setAt(i)} onClick={() => pick(h)} className={cn("flex w-full items-baseline gap-3 rounded-md px-3 py-2 text-left text-sm", i === at && "bg-wash")}><span className="w-28 shrink-0 text-soft">{h.type}</span><span className="font-medium">{h.title}</span><span className="truncate text-soft">{h.detail}</span></button></li>)}
        {term && !isFetching && data.length === 0 && <li className="py-8 text-center text-sm text-soft">Nothing found for "{term}"</li>}
      </ul>
    </Modal>
  );
}

export function Shell({ user, children }: { user: User; children: ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const settings = useSettings();
  const open = useComposer();
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const add = (label: string, kind: FormKind, icon: ReactNode) => ({ label, icon, onSelect: () => open(kind) });
  const signOut = async () => { await api.post("/auth/logout"); window.dispatchEvent(new Event("signed-out")); };
  const brand = <Link to="/" className="flex items-center gap-2.5 px-6 py-5 text-white"><img src="/icon.svg" alt="" className="size-7 rounded-md ring-1 ring-white/25" /><span className="truncate font-semibold">{settings?.businessName ?? "FBA Manager"}</span></Link>;
  return (
    <div className="lg:pl-60">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-side lg:flex">{brand}<Nav /></aside>
      {drawer && <div className="fixed inset-0 z-40 lg:hidden"><button type="button" aria-label="Close menu" className="absolute inset-0 bg-[#0c1a19]/45" onClick={() => setDrawer(false)} /><aside className="relative flex h-full w-64 flex-col bg-side"><button type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute top-4.5 right-3 p-1.5 text-white"><X className="size-5" /></button>{brand}<Nav onGo={() => setDrawer(false)} /></aside></div>}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-canvas/95 px-4 sm:px-6">
        <Button variant="ghost" size="icon" aria-label="Open menu" className="-ml-2 lg:hidden" onClick={() => setDrawer(true)}><MenuIcon /></Button>
        <button type="button" onClick={() => setSearch(true)} className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm text-soft hover:border-soft sm:max-w-sm"><Search className="size-4 shrink-0" aria-hidden /><span className="truncate">Find an order, customer or SKU</span><kbd className="ml-auto hidden font-sans text-xs sm:block">Ctrl K</kbd></button>
        <div className="ml-auto flex items-center gap-2">
          {user.role !== "VIEWER" && <Menu trigger={<Button variant="primary"><Plus />Add</Button>} items={[add("Order", "order", <ShoppingCart />), add("Return", "return", <RotateCcw />), add(`Payment from ${settings?.uncleName ?? "uncle"}`, "payment", <HandCoins />), "line", add("Purchase", "purchase", <PackageOpen />), add("Dispatch to Amazon", "dispatch", <Truck />), "line", add("Expense", "expense", <ReceiptText />), add("Reimbursement", "reimbursement", <BadgeIndianRupee />), add("Settlement", "settlement", <WalletCards />)]} />}
          <Menu trigger={<Button variant="ghost" size="icon" aria-label={`Account: ${user.name}`}><CircleUserRound className="size-5!" /></Button>} items={[{ label: <span className="text-soft">{user.name}</span>, onSelect: () => {} }, "line", { label: "Sign out", icon: <LogOut />, onSelect: () => void signOut() }]} />
        </div>
      </header>
      <main id="main" ref={main} className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">{children}</main>
      {search && <SearchBox onClose={() => setSearch(false)} />}
    </div>
  );
}
