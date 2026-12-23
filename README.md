# FBA Manager

Runs an Amazon FBA business: products, Alibaba purchases, dispatches, stock, orders, returns, reimbursements, settlements with the seller account holder, expenses, GST and profit.

It runs on your own computer or on Vercel, and keeps its data in your own MongoDB database.

## Install

You need [Node.js](https://nodejs.org) 22 or newer, and a MongoDB database (step 2).

**1. Open a terminal in this folder and install the packages**

```bash
npm install
```

**2. Get a MongoDB connection string.** Choose one:

- **MongoDB Atlas (free, online).** Create a free cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas). Add a database user, and allow your IP address under Network Access. Then use Connect, then Drivers, and copy the string.
- **On this computer, with Docker.** Run `docker compose up -d`. The connection string in the example file already fits.

A plain local MongoDB also works if it runs as a replica set. MongoDB only allows transactions there, and the app needs them to keep stock correct.

**3. Tell the app where the database is**

```bash
cp server/.env.example server/.env        # Windows: copy server\.env.example server\.env
```

Open `server/.env` and set `MONGODB_URI`. With Atlas, put your password into the string. If the password has characters such as `@` or `/`, [encode them](https://www.mongodb.com/docs/atlas/troubleshoot-connection/#special-characters-in-connection-string-password).

**4. Create the collections and build the app**

```bash
npm run setup
```

**5. Start it**

```bash
npm start
```

Open <http://localhost:4000>. The first screen creates your owner account. Tick **Start with sample data** to look around first. You can clear it later in Settings, under Backup & data.

After this, `npm start` is all you need each day.

## Starting with your own data

1. **Products**: add the product, then a variant for each SKU with its price, GST rate and Amazon fee estimate.
2. **Purchases**: add each Alibaba batch and the date it arrived.
3. **Dispatches**: record what you sent, then confirm what Amazon received.
4. **Orders**: type them, or import a file from Reports & import.
5. When Amazon pays, enter the amount and the actual fees on the order.
6. **Settlements**: group paid orders, then record each payment you receive.

The planned mix of 50 units (AIR-11: 20, AIR-13: 7, PRO-11: 10, PRO-13: 13) is in the sample data. It is ordinary product data, so change it as you like.

## Put it online with Vercel

Follow [docs/DEPLOY-VERCEL.md](docs/DEPLOY-VERCEL.md). You can use the same database from your computer and from Vercel.

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Runs the built app on port 4000 |
| `npm run setup` | Creates collections and indexes, then builds |
| `npm run dev` | Development mode with live reload on port 5173 |
| `npm test` | Runs the automated tests in a separate database, named after yours with `_test` added |
| `npm run typecheck` | Checks the TypeScript |
| `npm run db:seed` | Adds sample data to an empty database |
| `npm run db:reset -- --yes` | **Deletes everything** in the configured database, including accounts |

## Backup

- **Settings, Backup & data, Download backup** saves one file with all business records. Keep it outside this computer. It has customer names and addresses, so keep it private.
- The app also saves a snapshot inside the database once a day while in use, and before every import, restore or clear. The last 30 are kept. They don't protect you if the database itself is lost.

## If something goes wrong

| Message | What to do |
| --- | --- |
| Could not connect to MongoDB | Check `MONGODB_URI`. With Atlas, check your IP address under Network Access. |
| Transaction numbers are only allowed on a replica set | Your local MongoDB is a single server. Use Atlas or `docker compose up -d`. |
| Port 4000 is already in use | Close the other copy, or change `PORT` in `server/.env`. |

## What it does not do

- **No live link to Amazon.** Orders, fees and payments come from typing or CSV/Excel import.
- **No GST filing.** The Tax page is a record for your accountant.
- **Estimated fees are only as good as the rates you enter.** They are labelled until you enter the actual fee.
- **One currency.** Changing it changes the symbol and converts nothing.
- **One owner login.** The server already checks Manager and Viewer roles, but there is no screen for adding people yet.

## More

- [How the money is worked out](docs/ACCOUNTING.md). Read this one: it lists every rule and assumption.
- [Database structure](docs/DATABASE.md)
- [How the parts work together](docs/ARCHITECTURE.md)
