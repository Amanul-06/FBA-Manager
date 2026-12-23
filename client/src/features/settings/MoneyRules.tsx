import { Card, Check, Notice } from "@/components/ui/basics";
import { api } from "@/lib/api";
import { useChange } from "@/lib/data";
import type { Settings } from "@/lib/types";

const RULES: [keyof Settings, string, string][] = [
  ["deductGstInProfit", "Deduct GST on sales from profit", "The GST inside your selling price is not yours to keep. Turn this off to see profit before GST."],
  ["deductAmazonShippingInProfit", "Deduct Amazon delivery from profit", "Turn this off if your actual Amazon fees already include delivery, so it isn't counted twice."],
  ["shippingAlreadyDeductedDefault", "New orders start with \"Delivery already deducted\" ticked", "Turn this on if you usually type the amount that reached the bank. You can still change it on each order."],
  ["claimInputGst", "GST on imports and expenses can be claimed back", "When this is on, that GST is not counted as a cost. Leave it off if you don't have your own GST registration."],
  ["reuseReturnedNumbers", "Give a returned unit's product number to the next sale", "When this is off, the number is retired and leaves a gap."],
];
export function MoneyRules({ s, owner }: { s: Settings; owner: boolean }) {
  const save = useChange((b) => api.put("/settings", b), "Rule changed. All figures are recalculated.");
  return (
    <Card title="How figures are worked out" flush><ul className="divide-y divide-line border-t border-line">{RULES.map(([k, label, hint]) => <li key={k} className="px-5 py-3.5"><Check label={<b className="font-medium">{label}</b>} hint={hint} checked={Boolean(s[k])} disabled={!owner || save.isPending} onChange={(e) => save.mutate({ [k]: e.target.checked })} /></li>)}</ul>
      <div className="px-5 py-4"><Notice>GST, delivery and claim-back rules also change past reports. The other two apply from the next order.</Notice></div></Card>
  );
}
