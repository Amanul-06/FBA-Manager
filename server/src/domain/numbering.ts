import type { ProductNumber } from "./types.js";

/**
 * Works out which product numbers a line must gain or give up so that it holds
 * exactly `wanted` active numbers. Pure: the caller saves the result.
 *
 * Numbers are permanent records, never row positions. With reuse on, the lowest
 * released number is handed out before a brand new one.
 */
export function planNumbers(all: Pick<ProductNumber, "id" | "status" | "orderItemId">[], orderItemId: string, wanted: number, reuse: boolean) {
  const mine = all.filter((n) => n.status === "ACTIVE" && n.orderItemId === orderItemId).map((n) => n.id).sort((a, b) => a - b);
  if (mine.length >= wanted) return { release: mine.slice(wanted), assign: [] as { number: number; reused: boolean }[] };
  const free = reuse ? all.filter((n) => n.status === "RELEASED").map((n) => n.id).sort((a, b) => a - b) : [];
  let max = all.reduce((m, n) => Math.max(m, n.id), 0);
  const assign: { number: number; reused: boolean }[] = [];
  for (let i = mine.length; i < wanted; i++) {
    const f = free.shift();
    assign.push(f !== undefined ? { number: f, reused: true } : { number: ++max, reused: false });
  }
  return { release: [] as number[], assign };
}
