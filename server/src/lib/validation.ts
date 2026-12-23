import { z } from "zod";
import { D } from "../domain/money.js";

const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const decimal = (places: number, label: string) =>
  z.union([z.string(), z.number()]).transform((v, ctx) => {
    const s = String(v).replace(/[₹,\s]/g, "");
    if (!new RegExp(`^-?\\d{1,11}(\\.\\d{1,${places}})?$`).test(s)) {
      ctx.addIssue({ code: "custom", message: `${label} must be a number with up to ${places} decimals` });
      return z.NEVER;
    }
    return D(s).toFixed(places);
  });
const nonNegative = (places: number, label = "Amount") => decimal(places, label).refine((v) => !D(v).isNegative(), `${label} cannot be negative`);

/** Money, zero or more. Blank means 0. */
export const money = z.preprocess((v) => blankToNull(v) ?? "0", nonNegative(2));
/** Money that keeps "not entered" (null) separate from zero. */
export const moneyOrNull = z.preprocess(blankToNull, nonNegative(2).nullable());
/** Can be negative, e.g. an Amazon statement after refunds. */
export const signedMoneyOrNull = z.preprocess(blankToNull, decimal(2, "Amount").nullable());
export const signedMoney = z.preprocess((v) => blankToNull(v) ?? "0", decimal(2, "Amount"));
export const unitCost = nonNegative(4, "Unit cost");
export const percent = z.preprocess((v) => blankToNull(v) ?? "0", nonNegative(3, "Percentage").refine((v) => D(v).lte(100), "Percentage cannot be above 100"));
export const day = z.iso.date("Enter a valid date");
export const dayOrNull = z.preprocess(blankToNull, day.nullable());
export const text = (label: string, max = 200) => z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);
export const textOrNull = z.preprocess((v) => (typeof v === "string" ? v.trim() || null : (v ?? null)), z.string().max(2000).nullable());
export const idOrNull = z.preprocess(blankToNull, z.string().nullable());
export const qty = z.coerce.number({ error: "Quantity must be a whole number" }).int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(1_000_000);
export const qty0 = z.coerce.number().int("Use a whole number").min(0, "Cannot be negative").max(1_000_000);
export const location = z.enum(["OWN", "AMAZON"]);
/** Blank reference = the server picks the next one. */
export const reference = z.preprocess((v) => (typeof v === "string" ? v.trim().toUpperCase() || null : null), z.string().max(40).nullable());
