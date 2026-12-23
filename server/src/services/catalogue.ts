import { z } from "zod";
import { transaction, type Tx } from "../db/connection.js";
import { Product as ProductModel, Variant as VariantModel } from "../db/models.js";
import { get, insert, list, loadWorld, remove, update } from "../db/repo.js";
import type { Product, Variant } from "../domain/types.js";
import { conflict, notFound } from "../lib/errors.js";
import { money, percent, qty0, text, textOrNull } from "../lib/validation.js";
import { log, type Actor } from "./common.js";

const sku = text("SKU", 40).transform((s) => s.toUpperCase());
export const productInput = z.object({ name: text("Product name"), description: textOrNull });
export const variantInput = z.object({
  name: text("Variant name"), sku, sellingPrice: money, feePercent: percent, feeFixed: money, gstRate: percent, packagingCost: money,
  plannedQty: qty0.default(0), reorderLevel: qty0.default(0),
});

export async function saveProduct(actor: Actor, id: string | null, input: z.infer<typeof productInput>) {
  return transaction(async (tx) => {
    const all = await list<Product>(ProductModel, tx);
    if (all.some((p) => p.id !== id && p.name.toLowerCase() === input.name.toLowerCase())) throw conflict(`A product called "${input.name}" already exists.`);
    const before = id ? all.find((p) => p.id === id) : null;
    if (id && !before) throw notFound("Product");
    const p = id ? await update<Product>(ProductModel, id, input, tx) : await insert<Product>(ProductModel, input, tx);
    await log(tx, actor, id ? "UPDATED" : "CREATED", "Product", p.id, `${id ? "Edited" : "Added"} product ${p.name}`, before, p);
    return p;
  });
}

export async function createVariant(tx: Tx, actor: Actor, productId: string, input: z.infer<typeof variantInput>) {
  if (!(await get<Product>(ProductModel, productId, tx))) throw notFound("Product");
  if (await VariantModel.exists({ sku: input.sku }).session(tx)) throw conflict(`SKU ${input.sku} is already used.`, "DUPLICATE_SKU");
  const v = await insert<Variant>(VariantModel, { ...input, productId }, tx);
  await log(tx, actor, "CREATED", "Variant", v.id, `Added variant ${v.sku}`, null, v);
  return v;
}

export async function saveVariant(actor: Actor, productId: string | null, id: string | null, input: z.infer<typeof variantInput>) {
  return transaction(async (tx) => {
    if (!id) return createVariant(tx, actor, productId!, input);
    const before = await get<Variant>(VariantModel, id, tx);
    if (!before) throw notFound("Variant");
    if (await VariantModel.exists({ sku: input.sku, _id: { $ne: id } }).session(tx)) throw conflict(`SKU ${input.sku} is already used.`, "DUPLICATE_SKU");
    const v = await update<Variant>(VariantModel, id, input, tx);
    await log(tx, actor, "UPDATED", "Variant", id, `Edited variant ${v.sku}`, before, v);
    return v;
  });
}

export async function setArchived(actor: Actor, kind: "Product" | "Variant", id: string, archived: boolean) {
  return transaction(async (tx) => {
    const m = kind === "Product" ? ProductModel : VariantModel;
    if (!(await get(m, id, tx))) throw notFound(kind);
    const row = await update<any>(m, id, { archivedAt: archived ? new Date() : null }, tx);
    await log(tx, actor, archived ? "ARCHIVED" : "RESTORED", kind, id, `${archived ? "Archived" : "Restored"} ${kind.toLowerCase()} ${row.sku ?? row.name}`);
    return row;
  });
}

/** Only something never used can be deleted. Anything with history is archived instead. */
export async function deleteCatalogueItem(actor: Actor, kind: "Product" | "Variant", id: string) {
  return transaction(async (tx) => {
    const w = await loadWorld(tx);
    if (kind === "Product") {
      const p = w.products.find((x) => x.id === id);
      if (!p) throw notFound("Product");
      if (w.variants.some((v) => v.productId === id)) throw conflict("This product still has variants. Delete or archive them first.");
      await remove(ProductModel, id, tx);
      return log(tx, actor, "DELETED", "Product", id, `Deleted product ${p.name}`, p);
    }
    const v = w.variants.find((x) => x.id === id);
    if (!v) throw notFound("Variant");
    const used = w.batches.some((b) => b.lines.some((l) => l.variantId === id)) || w.orders.some((o) => o.items.some((i) => i.variantId === id)) ||
      w.reimbursements.some((r) => r.variantId === id) || w.taxRecords.some((r) => r.variantId === id);
    if (used) throw conflict(`${v.sku} has history, so it can't be deleted. Archive it instead.`, "HAS_HISTORY");
    await remove(VariantModel, id, tx);
    return log(tx, actor, "DELETED", "Variant", id, `Deleted variant ${v.sku}`, v);
  });
}
