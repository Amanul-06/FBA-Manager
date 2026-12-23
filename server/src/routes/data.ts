/** Create, edit and delete routes. Each one validates its input and calls a service. */
import { Router, type Request } from "express";
import { z } from "zod";
import { transaction } from "../db/connection.js";
import { Setting } from "../db/models.js";
import { getSettings } from "../db/repo.js";
import { requireOwner } from "../lib/auth.js";
import { money, percent, text } from "../lib/validation.js";
import { adjustmentInput, createAdjustment, deleteAdjustment } from "../services/adjustments.js";
import { deleteCatalogueItem, productInput, saveProduct, saveVariant, setArchived, variantInput } from "../services/catalogue.js";
import { log } from "../services/common.js";
import * as F from "../services/finance.js";
import * as P from "../services/purchasing.js";
import * as S from "../services/sales.js";

export const dataRoutes = Router();
const r = dataRoutes;
const id = (req: Request) => String(req.params.id);

/** Registers POST /path, PUT /path/:id and DELETE /path/:id. */
function crud<I>(path: string, schema: z.ZodType<I>, save: ((a: any, id: string | null, input: I) => Promise<unknown>) | null, remove: (a: any, id: string) => Promise<unknown>) {
  if (save) {
    r.post(path, async (req, res) => { res.status(201).json(await save(req.user!, null, schema.parse(req.body))); });
    r.put(`${path}/:id`, async (req, res) => { res.json(await save(req.user!, id(req), schema.parse(req.body))); });
  }
  r.delete(`${path}/:id`, async (req, res) => { await remove(req.user!, id(req)); res.status(204).end(); });
}

crud("/products", productInput, saveProduct, (a, i) => deleteCatalogueItem(a, "Product", i));
r.post("/products/:id/variants", async (req, res) => { res.status(201).json(await saveVariant(req.user!, id(req), null, variantInput.parse(req.body))); });
r.put("/variants/:id", async (req, res) => { res.json(await saveVariant(req.user!, null, id(req), variantInput.parse(req.body))); });
r.delete("/variants/:id", async (req, res) => { await deleteCatalogueItem(req.user!, "Variant", id(req)); res.status(204).end(); });
for (const [path, kind] of [["/products", "Product"], ["/variants", "Variant"]] as const)
  r.post(`${path}/:id/archive`, async (req, res) => { res.json(await setArchived(req.user!, kind, id(req), z.object({ archived: z.boolean() }).parse(req.body).archived)); });

crud("/purchases", P.batchInput, P.saveBatch, P.deleteBatch);
crud("/dispatches", P.dispatchInput, P.saveDispatch, P.deleteDispatch);
r.post("/adjustments", async (req, res) => { res.status(201).json(await createAdjustment(req.user!, adjustmentInput.parse(req.body))); });
crud("/adjustments", adjustmentInput, null, deleteAdjustment);
crud("/orders", S.orderInput, S.saveOrder, S.deleteOrder);
crud("/returns", S.returnInput, S.saveReturn, S.deleteReturn);
crud("/settlements", F.settlementInput, F.saveSettlement, F.deleteSettlement);
crud("/payments", F.paymentInput, F.savePayment, (a, i) => F.deleteSimple(a, "Payment", i));
crud("/reimbursements", F.reimbursementInput, F.saveReimbursement, (a, i) => F.deleteSimple(a, "Reimbursement", i));
crud("/expenses", F.expenseInput, F.saveExpense, (a, i) => F.deleteSimple(a, "Expense", i));
crud("/tax", F.taxInput, F.saveTaxRecord, (a, i) => F.deleteSimple(a, "Tax", i));

const names = z.array(z.string().trim().min(1).max(60)).max(50).transform((x) => [...new Set(x)]);
const settingsInput = z.object({
  businessName: text("Business name", 100), currency: z.string().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code, such as INR"), uncleName: text("Name", 60),
  returnWindowDays: z.coerce.number().int().min(0).max(365), defaultGstRate: percent, defaultFeePercent: percent, defaultFeeFixed: money,
  expenseCategories: names, paymentModes: names, deductGstInProfit: z.boolean(), deductAmazonShippingInProfit: z.boolean(), shippingAlreadyDeductedDefault: z.boolean(),
  claimInputGst: z.boolean(), reuseReturnedNumbers: z.boolean(), statusLabels: z.record(z.string().max(40), z.string().trim().max(60)),
}).partial();
r.put("/settings", requireOwner, async (req, res) => {
  const patch = settingsInput.parse(req.body);
  res.json(await transaction(async (tx) => {
    const before = await getSettings(tx);
    const after = { ...before, ...patch };
    await Setting.updateOne({ _id: "app" }, { $set: { value: after } }, { upsert: true, session: tx });
    await log(tx, req.user!, "UPDATED", "Settings", null, `Changed settings: ${Object.keys(patch).join(", ")}`, before, after);
    return after;
  }));
});
