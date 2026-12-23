import { Archive, ArchiveRestore, Calculator, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable, type Col } from "@/components/DataTable";
import { RowMenu } from "@/components/RowMenu";
import { Badge, Button, Card, Check, Empty, Facts, Money, Mono, Notice, PageHead, Ready } from "@/components/ui/basics";
import { Modal } from "@/components/ui/overlays";
import { useComposer } from "@/features/Composer";
import { api } from "@/lib/api";
import { useCanEdit, useChange, useData } from "@/lib/data";
import { int, plural } from "@/lib/format";
import type { Product, Variant } from "@/lib/types";

/** What one unit really costs, what it earns, and the lowest safe price. */
function PriceCheck({ v, onClose }: { v: Variant; onClose: () => void }) {
  const c = v.priceCheck;
  const open = useComposer();
  return (
    <Modal title={`Price check: ${v.sku}`} note={c ? `Cost is based on ${c.basis}.` : undefined} onClose={onClose} footer={<Button onClick={() => { onClose(); open("variant", { record: v }); }}>Change price</Button>}>
      {!c ? <Empty title="No cost to compare with yet">Add this variant to a purchase first.</Empty> : (
        <>
          <Facts items={[["Selling price", <Money value={v.sellingPrice} />], ["GST inside the price", <Money value={-Number(c.gst)} />], ["Estimated Amazon fees", <Money value={-Number(c.fees)} />], ["Product, import and shipping", <Money value={-Number(c.unitCost)} />], ["Packaging", <Money value={-Number(c.packaging)} />], [<b className="text-ink">Profit per unit</b>, <><Money value={c.profit} signed /> <span className="font-normal text-soft">({Number(c.marginPercent).toFixed(1)}%)</span></>]]} />
          <Notice className="mt-4" tone={Number(c.profit) < 0 ? "bad" : "note"}>{c.breakEven ? <>The lowest price that doesn't lose money is <b><Money value={c.breakEven} /></b>.</> : "Fees and GST take more than the whole price, so no price breaks even."} Advertising, returns and Amazon delivery are not included.</Notice>
        </>
      )}
    </Modal>
  );
}

export function Products() {
  const q = useData<Product[]>("/products");
  const open = useComposer();
  const edit = useCanEdit();
  const [archived, setArchived] = useState(false);
  const [check, setCheck] = useState<Variant | null>(null);
  const archive = useChange((x: { path: string; archived: boolean }) => api.post(`${x.path}/archive`, { archived: x.archived }));
  const cols: Col<Variant>[] = [
    { key: "sku", head: "SKU", sort: (v) => v.sku, cell: (v) => <><Mono>{v.sku}</Mono><span className="block text-soft">{v.name}</span>{v.archivedAt && <Badge className="mt-1">Archived</Badge>}</> },
    { key: "price", head: "Price", right: true, sort: (v) => Number(v.sellingPrice), cell: (v) => <Money value={v.sellingPrice} /> },
    { key: "unit", head: "Profit/unit", right: true, sort: (v) => Number(v.priceCheck?.profit ?? 0), cell: (v) => <button type="button" className="underline decoration-line-strong underline-offset-4 hover:decoration-ink" onClick={() => setCheck(v)}>{v.priceCheck ? <Money value={v.priceCheck.profit} signed /> : "Check"}</button> },
    { key: "stock", head: "In stock", right: true, sort: (v) => v.stock, cell: (v) => <>{int(v.stock)}{!v.archivedAt && v.stock <= v.reorderLevel && <Badge tone={v.stock <= 0 ? "bad" : "warn"} className="ml-2">{v.stock <= 0 ? "Out" : "Low"}</Badge>}<span className="block text-soft">{v.own} here, {v.amazon} Amazon</span></> },
    { key: "days", head: "Lasts", right: true, sort: (v) => v.daysLeft, cell: (v) => (v.daysLeft === null ? <span className="text-soft">No recent sales</span> : <>{plural(v.daysLeft, "day")}<span className="block text-soft">{v.soldLast30} sold in 30 days</span></>) },
    { key: "sold", head: "Sold", right: true, sort: (v) => v.unitsSold, cell: (v) => int(v.unitsSold) },
    { key: "returned", head: "Returned", right: true, sort: (v) => v.returned, cell: (v) => int(v.returned) },
    { key: "sales", head: "Total sales", right: true, sort: (v) => Number(v.totalSales), cell: (v) => <Money value={v.totalSales} /> },
    { key: "profit", head: "Profit", right: true, sort: (v) => Number(v.netProfit), cell: (v) => <Money value={v.netProfit} signed /> },
    { key: "menu", head: <span className="sr-only">Actions</span>, right: true, cell: (v) => <RowMenu name={v.sku} path={`/variants/${v.id}`} body="Only a variant that was never used can be deleted." onEdit={() => open("variant", { record: v })} extra={[{ label: "Price check", icon: <Calculator />, onSelect: () => setCheck(v) }, v.archivedAt ? { label: "Restore", icon: <ArchiveRestore />, onSelect: () => archive.mutate({ path: `/variants/${v.id}`, archived: false }) } : { label: "Archive", icon: <Archive />, onSelect: () => archive.mutate({ path: `/variants/${v.id}`, archived: true }) }]} /> },
  ];
  return (
    <>
      <PageHead title="Products">{edit && <Button variant="primary" onClick={() => open("product")}><Plus />Add product</Button>}</PageHead>
      <Ready q={q}>{(all) => {
        const products = all.filter((p) => archived || !p.archivedAt);
        const hidden = all.some((p) => p.archivedAt || p.variants.some((v) => v.archivedAt));
        return (
          <div className="space-y-5">
            {hidden && <Check label="Show archived" checked={archived} onChange={(e) => setArchived(e.target.checked)} />}
            {products.length === 0 && <Card><Empty title="No products yet" action={edit && <Button variant="primary" onClick={() => open("product")}>Add a product</Button>}>Add a product, then one variant for each SKU you sell.</Empty></Card>}
            {products.map((p) => (
              <section key={p.id}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div><h2 className="font-semibold">{p.name} {p.archivedAt && <Badge>Archived</Badge>}</h2>{p.description && <p className="text-sm text-soft">{p.description}</p>}</div>
                  {edit && <div className="flex items-center gap-1"><Button onClick={() => open("variant", { preset: { productId: p.id } })}><Plus />Add variant</Button><RowMenu name={p.name} path={`/products/${p.id}`} body="Only a product without variants can be deleted." onEdit={() => open("product", { record: p })} extra={[{ label: p.archivedAt ? "Restore" : "Archive", icon: p.archivedAt ? <ArchiveRestore /> : <Archive />, onSelect: () => archive.mutate({ path: `/products/${p.id}`, archived: !p.archivedAt }) }]} /></div>}
                </div>
                <DataTable rows={p.variants.filter((v) => archived || !v.archivedAt)} cols={cols} empty={<Empty title="No variants yet">Add one variant for each SKU.</Empty>} />
              </section>
            ))}
          </div>
        );
      }}</Ready>
      {check && <PriceCheck v={check} onClose={() => setCheck(null)} />}
    </>
  );
}
