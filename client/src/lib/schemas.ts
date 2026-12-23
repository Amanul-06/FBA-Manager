/** Friendly checks before sending. The server validates everything again. */
import { z } from "zod";
export const amount = z.string().trim().regex(/^\d{1,11}(\.\d{1,2})?$/, "Enter an amount, such as 250 or 250.50");
export const amountOrBlank = z.string().trim().regex(/^(\d{1,11}(\.\d{1,2})?)?$/, "Enter an amount, such as 250 or 250.50");
export const signedOrBlank = z.string().trim().regex(/^(-?\d{1,11}(\.\d{1,2})?)?$/, "Enter an amount, such as 250 or -40");
export const unitCost = z.string().trim().regex(/^\d{1,11}(\.\d{1,4})?$/, "Enter the cost of one unit");
export const rate = z.string().trim().regex(/^\d{1,3}(\.\d{1,3})?$/, "Enter a percentage").refine((v) => Number(v) <= 100, "Can't be above 100");
export const units = z.string().trim().regex(/^[1-9]\d{0,6}$/, "Enter a whole number");
export const unitsOrZero = z.string().trim().regex(/^\d{1,7}$/, "Enter a whole number");
export const day = z.string().min(1, "Choose a date");
export const need = (what: string) => z.string().trim().min(1, `${what} is required`);
/** Server decimals such as "250.00" shown the way people type them. */
export const show = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v).includes(".") ? String(v).replace(/\.?0+$/, "") : String(v));
