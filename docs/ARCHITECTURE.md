# How the parts work together

```
client (React)  ──/api──>  routes ──> services ──> MongoDB
                              │           │
                              │           └── one transaction per change
                              └── reads ──> Ledger (domain) ──> figures
```

| Folder | Job |
| --- | --- |
| `server/src/domain` | Pure calculations: cost, stock, status, settlement, profit. No database code |
| `server/src/services` | Checks and saves changes, builds screens' data, reports, import, backup |
| `server/src/routes` | Web addresses, sign-in and permission checks |
| `server/src/db` | Collections, connection, loading |
| `api/index.ts`, `vercel.json` | Runs the same server on Vercel |
| `client/src/features` | One folder per screen |
| `client/src/components` | Shared table, form, chart and dialog parts |
| `server/tests` | Automated tests |

## What one action touches

| You do this | The app does this, all or nothing |
| --- | --- |
| Mark a purchase as arrived | Adds stock at your location at the batch's cost |
| Record a dispatch | Moves stock to Amazon, and adds this dispatch's shipping to those units |
| Confirm receipt | Marks missing units as a stock loss |
| Add an order | Takes the oldest stock, assigns product numbers, estimates fees |
| Record a return | Updates sales and frees the number. Restocks only after approval |
| Refunded, not returned | Removes the sale and keeps the number used. The dashboard asks for a claim |
| Receive a reimbursement | Adds it to that order's profit once |
| Add a settlement | Locks its orders to it and works out what is due |
| Record a payment | Lowers the balance of the settlements you choose |

Every change is also written to Activity.

## Safety

- Every write runs in a MongoDB transaction and takes the same lock first. Two people can't sell the last unit twice.
- Stock can't go below zero, except through an adjustment where the owner explicitly allows it.
- A purchase or dispatch that later records depend on can't be deleted.
- All profit reports add up the same list of events, so daily, monthly, variant and total figures always agree.

## Adding Amazon's API later

Imports in `server/src/services/imports.ts` end in the same functions as the forms (`saveOrder`, `setOrderAmounts`). A future Amazon connection can call those functions and get the same checks.
