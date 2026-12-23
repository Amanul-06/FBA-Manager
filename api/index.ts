/** Entry point on Vercel. On your own computer, server/src/index.ts is used instead. */
import { attachDatabasePool } from "@vercel/functions";
import express from "express";
import mongoose from "mongoose";
import { createApp } from "../server/src/app.js";
import { connect } from "../server/src/db/connection.js";

// One connection for each running copy, shared by all its requests. A failed attempt is tried again on the next request.
let ready: Promise<void> | null = null;
const database = () => (ready ??= connect().then(
  () => attachDatabasePool(mongoose.connection.getClient() as never),
  async (e) => { ready = null; await mongoose.disconnect().catch(() => {}); throw e; },
));

const app = express();
app.disable("x-powered-by");
app.use(async (_req, res, next) => {
  try { await database(); next(); }
  catch (e) {
    console.error("Could not connect to MongoDB:", (e as Error).message);
    res.status(503).json({ error: { code: "NO_DATABASE", message: "The app can't reach its database. Check MONGODB_URI in Vercel, and that Atlas Network Access allows 0.0.0.0/0." } });
  }
});
app.use(createApp());
export default app;
