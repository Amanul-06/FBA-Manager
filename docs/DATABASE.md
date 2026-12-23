# Database structure

MongoDB. The schema and indexes are defined in `server/src/db/models.ts` and created by `npm run db:init`.

- IDs are UUID strings, except product numbers, where the number itself is the ID.
- Money is stored as `Decimal128`, never as a floating point number.
- Business dates are `YYYY-MM-DD` text, so a time zone can't move them.

| Collection | Holds | Unique or indexed |
| --- | --- | --- |
| `users`, `sessions` | Accounts (hashed passwords) and logins (hashed tokens, expire by themselves) | email, token |
| `loginLimits` | Failed sign-ins per address, for 15 minutes | |
| `settings` | Business settings | |
| `products` | Product names | name |
| `variants` | SKU, price, fee rates, GST rate, reorder level | SKU, product |
| `purchaseBatches` | One Alibaba order, with its lines and shared costs | batch ID |
| `dispatches` | One shipment to Amazon, with a line per batch and SKU | dispatch ID |
| `inventoryTransactions` | Every stock movement. Only added to, never edited | variant + location, source record |
| `stockAdjustments` | Manual corrections with a reason | reference |
| `orders` | Order, items, and the exact stock each item used | Amazon order ID, serial, date, settlement |
| `productNumbers` | One per unit sold, with its history | the number |
| `returns` | Status, condition, approval, refund | reference, order |
| `reimbursements` | Claims and money received | reference |
| `settlements`, `unclePayments` | What is due, and payments split over settlements | reference |
| `expenses`, `taxRecords` | Running costs, manual tax corrections | date |
| `activityLogs` | Who changed what, before and after | time |
| `backupSnapshots` | Compressed automatic backups | |
| `locks` | One record that makes stock changes happen one at a time | |

## How they connect

```
products ─< variants
purchaseBatches ─< lines ─< dispatches.lines ─< orders.items.allocations
orders ─< items ─< productNumbers
   │        └──< returns
   ├──< reimbursements
   └──> settlements ─< unclePayments.allocations
every stock change ──> inventoryTransactions
```

Calculated values such as profit, stock on hand and balances are **not stored**. They are worked out from these records, so they can't disagree with them.
