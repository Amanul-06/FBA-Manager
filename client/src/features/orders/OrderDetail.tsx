import { ArrowLeft, BadgeIndianRupee, HandCoins, Pencil, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, Facts, Money, Mono, Notice, PageHead, Ready, Status } from "@/components/ui/basics";
import { useComposer } from "@/features/Composer";
import { useCanEdit, useData, useSettings } from "@/lib/data";
import { date } from "@/lib/format";
import { labelOf } from "@/lib/labels";
import type { Order, OrderItem, Reimbursement, Return } from "@/lib/types";

/** Step by step from the price to the profit, the same way the server adds it up. */
function ItemMath({ i, gst, ship }: { i: OrderItem; gst: boolean; ship: boolean }) {
  const minus = (v: string) => -Number(v);
  const rows: [ReactNode, number, boolean?][] = [
    [`Total sales, ${i.keptQuantity} of ${i.quantity} kept`, Number(i.totalSales), true], ["GST", gst ? minus(i.gst) : 0], [<>Amazon fees <Badge icon={false} tone={i.feesAreEstimated ? "warn" : "good"}>{i.feesAreEstimated ? "Estimated" : "Actual"}</Badge></>, minus(i.feesUsed), true], ["Product cost", minus(i.productCost), true],
    ["Packaging", minus(i.packagingCost)], ["Other extra cost", minus(i.miscCost)], ["Amazon delivery", ship ? minus(i.amazonShipping) : 0], ["Returned units not restocked", minus(i.returnStockLoss)], ["Return fees", minus(i.returnFees)], ["Kept from partial refund", Number(i.refundRetained)], ["Amazon reimbursement", Number(i.reimbursement)],
  ];
  return <Facts items={[...rows.filter(([, v, always]) => always || v !== 0).map(([k, v]): [ReactNode, ReactNode] => [k, <Money value={v} />]), [<b className="text-ink">Profit or loss</b>, <Money value={i.profit} signed />]]} />;
}

export function OrderDetail() {
  const { id } = useParams();
  const q = useData<Order>(`/orders/${id}`);
  const returns = useData<Return[]>("/returns").data?.filter((r) => r.orderId === id) ?? [];
  const claims = useData<Reimbursement[]>("/reimbursements").data?.filter((r) => r.orderId === id) ?? [];
  const s = useSettings();
  const open = useComposer();
  const edit = useCanEdit();
  const uncle = s?.uncleName ?? "Uncle";
  return (
    <>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1.5 text-sm text-soft hover:text-ink"><ArrowLeft className="size-4" />Orders</Link>
      <Ready q={q}>{(o) => {
        const lost = returns.some((r) => r.status === "REFUNDED_NOT_RETURNED");
        const claimed = claims.some((c) => c.kind === "REFUNDED_NOT_RETURNED" && c.status !== "REJECTED");
        return (
          <>
            <PageHead title={o.amazonOrderId} note={<span className="flex flex-wrap items-center gap-2">SL No. {o.serial}, ordered {date(o.orderDate)}<Status code={o.displayStatus} />{o.returnStatus && <Status code={o.returnStatus} />}</span>}>
              {edit && <>{o.status !== "CANCELLED" && <Button onClick={() => open("return", { preset: { orderId: o.id } })}><RotateCcw />Record return</Button>}{o.amazonAmountReceived !== null && !o.settlementId && <Button onClick={() => open("settlement", { preset: { orderIds: [o.id] } })}><HandCoins />Settle</Button>}<Button variant="primary" onClick={() => open("order", { record: o })}><Pencil />Edit order</Button></>}
            </PageHead>
            {lost && !claimed && <Notice tone="warn" className="mb-4">This order was refunded but not returned, and has no reimbursement claim. {edit && <Button variant="link" onClick={() => open("reimbursement", { preset: { orderId: o.id, kind: "REFUNDED_NOT_RETURNED" } })}>Add the claim</Button>}</Notice>}
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
              <div className="space-y-4">
                {o.items.map((i) => (
                  <Card key={i.id} title={<><Mono>{i.sku}</Mono> <span className="font-normal text-soft">{i.variantName}</span></>} actions={<span className="text-sm text-soft">Product no. {i.productNumbers.length ? <b className="num font-medium text-ink">{i.productNumbers.join(", ")}</b> : "none"}</span>}>
                    <p className="mb-1 text-sm text-soft">{i.quantity} × <Money value={i.unitPrice} />. Total business <Money value={i.totalBusiness} />.</p>
                    <ItemMath i={i} gst={s?.deductGstInProfit ?? true} ship={s?.deductAmazonShippingInProfit ?? true} />
                  </Card>
                ))}
                {(returns.length > 0 || claims.length > 0) && <Card title="Returns and reimbursements">
                  <ul className="divide-y divide-line text-sm">
                    {returns.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"><Mono>{r.reference}</Mono><span>{r.quantity} × {r.sku}</span><Status code={r.status} />{r.condition && <Status code={r.condition} />}<span className="text-soft">{r.restockQuantity > 0 ? `${r.restockQuantity} back in stock` : ""}</span>{edit && <Button variant="link" className="ml-auto" onClick={() => open("return", { record: r })}>Edit</Button>}</li>)}
                    {claims.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5"><Mono>{c.reference}</Mono><BadgeIndianRupee className="size-4 text-soft" aria-hidden /><Money value={c.amountReceived ?? c.approvedAmount ?? c.claimAmount} /><Status code={c.status} />{edit && <Button variant="link" className="ml-auto" onClick={() => open("reimbursement", { record: c })}>Edit</Button>}</li>)}
                  </ul>
                </Card>}
              </div>
              <div className="space-y-4">
                <Card title="Totals"><Facts items={[["Total business", <Money value={o.totalBusiness} />], ["Total sales", <Money value={o.totalSales} />], ["Profit or loss", <Money value={o.profit} signed />]]} /></Card>
                <Card title={`Settlement with ${uncle}`}>
                  <Facts items={[["Amazon paid", o.amazonAmountReceived === null ? "Not yet" : <Money value={o.amazonAmountReceived} />], [o.shippingAlreadyDeducted ? "Delivery, already deducted" : "Amazon delivery", o.shippingAlreadyDeducted ? <span className="text-soft">(<Money value={o.amazonShippingCost} />)</span> : <Money value={-Number(o.amazonShippingCost)} />], [o.gstOverridden ? "Tax, entered by hand" : "GST", <Money value={-Number(o.gstUsed)} />], [<b className="text-ink">Due to me</b>, o.amazonAmountReceived === null ? "–" : <Money value={o.settlementAmount} />],
                    ["Settlement", o.settlementReference ? <Link className="text-brand hover:underline" to="/settlements">{o.settlementReference}</Link> : "None yet"], ...(o.settlementState ? [["Status", <Status code={o.settlementState} />] as [string, ReactNode]] : []), [`Paid by ${uncle}`, o.settlementKind === "PERIOD" ? "Paid with the period" : <><Money value={o.receivedFromUncle ?? 0} />{o.settlementDate && <span className="block font-normal text-soft">{date(o.settlementDate)}</span>}</>], ["Still owed", o.settlementKind === "PERIOD" ? "See settlement" : <Money value={o.outstanding} />]]} />
                  {o.gstOverridden && <p className="mt-2 text-sm text-soft">Calculated GST is <Money value={o.gstCalculated} />.</p>}
                </Card>
                <Card title="Customer and delivery"><Facts items={[["Name", o.customerName ?? "–"], ["Payment", o.paymentMode ?? "–"], ["Address", [o.address, o.state, o.pincode].filter(Boolean).join(", ") || "–"], ["Shipped from", labelOf(o.shipFrom, s)], ["Delivered", date(o.deliveryDate)], ["Return period ends", date(o.returnWindowEnd)]]} />{o.notes && <p className="mt-2 text-sm">{o.notes}</p>}</Card>
              </div>
            </div>
          </>
        );
      }}</Ready>
    </>
  );
}
