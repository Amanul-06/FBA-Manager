# How the money is worked out

Rules marked **setting** can be changed in Settings, Money rules. All reports are recalculated from the records, so a changed rule or corrected record updates past figures too.

## Cost of a unit

```
shared cost per unit = (Alibaba shipping + duties + other costs) ÷ units in the batch
acquisition cost     = purchase price + shared cost per unit
cost at Amazon       = acquisition cost + (dispatch shipping ÷ units in that dispatch)
```

- Shared costs are split by quantity, not by price.
- Dispatch shipping is added only to the units in that dispatch.
- Sales use the oldest stock first (oldest dispatch for Amazon, oldest purchase for your location). An order keeps the exact stock it used, so later batches never change it.
- If you correct a batch's cost, orders that used that batch change too. The correction appears in Activity.
- "GST in duties" is for the Tax page only. Include it in the duties total.

## Business and sales

- **Total Business**: every order that was not cancelled, at quantity × price.
- **Total Sales**: the same, less units returned or refunded. A requested, approved, in-transit or rejected return does not reduce it. For a partial refund, the part you kept stays.
- Prices **include GST**. GST inside a price is `price × rate ÷ (100 + rate)`.

## Profit

```
  Total Sales
− GST on sales                         (setting, on)
− Amazon fees                          (actual if entered, otherwise the estimate)
− Amazon delivery on the order         (setting, on)
− Product cost of units kept by customers
− Packaging and miscellaneous
− Return losses                        (return fees, and cost of returned units not restocked)
− Stock losses                         (units Amazon never received, write-offs)
− Other business expenses
+ Reimbursements received
= Net profit
```

- Sales, their costs and any later return count on the **order date**. Reimbursements count on the date received. Expenses count on their own date.
- A returned order keeps its full Amazon fee until you enter the actual one, because Amazon doesn't always refund all of it.
- A return goes back to stock only when it arrives, you mark its condition, and you approve it. Damaged units and units with missing parts can't be restocked. Until it is restocked, its cost is a loss.
- If a unit comes back to your location, the dispatch shipping already spent on it is a loss.
- GST on imports and expenses is a cost, unless you turn on the claim-back rule (**setting**, off).
- An expense marked "already included" is kept on record and left out of profit.

**Check for double counting:** if the actual fees you type already include delivery, leave the order's delivery cost blank or turn off the delivery rule.

## Reimbursements

- For "refunded, not returned" there is one claim per order. The app refuses a second one.
- A claim counts in profit only when its status is Received, and it counts once.
- It is not added to what the account holder owes you. If the money came inside an Amazon payment you entered, tick "Already part of an Amazon payment". This is a note and does not change the profit.

## Settlements

```
due to me = Amazon amount − delivery − GST
```

- Tick **Delivery already deducted** when the Amazon amount is what remained after delivery. It is then not subtracted again. The default for new orders is a **setting**.
- A **Tax paid override** replaces calculated GST, in both profit and settlement. 0 is a valid override.
- Nothing is due for an order until you enter what Amazon paid.
- Each order can be in one settlement only.
- A settlement **by order** adds up its orders. A settlement **for a period** uses the totals you type, and shows a warning if the linked orders add up to something else.
- Delivery or tax typed only on a period settlement does not change profit. Profit comes from the orders.
- One payment can cover several settlements, and a settlement can have several payments. Unmatched money is credit and lowers the balance.

```
owed to me = due on settlements + due on paid orders not yet in a settlement − all payments received
```

## Product numbers

Numbers run 1, 2, 3 across all SKUs, one for each unit sold. When a unit is returned, its number goes to the next sale (**setting**). A refunded unit that never came back keeps its number. The full history is on the Orders page, under Product numbers.

## Return period

Closes 10 days after delivery by default. Change it in Settings, or for a single order.
