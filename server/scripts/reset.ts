/** Deletes everything in the configured database, including logins. Needs --yes. */
import mongoose from "mongoose";
import { connect, disconnect } from "../src/db/connection.js";
if (!process.argv.includes("--yes")) {
  console.log("This deletes ALL data, logins and snapshots. To go ahead, run: npm run db:reset -- --yes");
  process.exit(1);
}
await connect();
await mongoose.connection.db!.dropDatabase();
await disconnect();
await connect();
console.log("The database is empty again.");
await disconnect();
