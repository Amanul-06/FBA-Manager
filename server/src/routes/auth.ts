import { createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { rateLimit, type Store } from "express-rate-limit";
import { z } from "zod";
import { transaction } from "../db/connection.js";
import { LoginLimit, Session, User } from "../db/models.js";
import { insert, plain } from "../db/repo.js";
import { checkPassword, endSession, hashPassword, requireUser, startSession } from "../lib/auth.js";
import { AppError, badRequest, conflict } from "../lib/errors.js";
import { text } from "../lib/validation.js";
import { loadDemoData } from "../services/demo.js";

export const authRoutes = Router();
const WINDOW = 15 * 60_000;
const store: Store = {
  async increment(key) {
    const now = new Date(), open = { $gt: ["$resetAt", now] };
    const row = await LoginLimit.findOneAndUpdate({ _id: key },
      [{ $set: { hits: { $cond: [open, { $add: ["$hits", 1] }, 1] }, resetAt: { $cond: [open, "$resetAt", new Date(now.getTime() + WINDOW)] } } }],
      { upsert: true, returnDocument: "after", timestamps: false, updatePipeline: true }).lean<any>();
    return { totalHits: row.hits, resetTime: row.resetAt };
  },
  async decrement(key) { await LoginLimit.updateOne({ _id: key, hits: { $gt: 0 } }, { $inc: { hits: -1 } }); },
  async resetKey(key) { await LoginLimit.deleteOne({ _id: key }); },
};
const limit = rateLimit({ store, windowMs: WINDOW, limit: 20, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true, message: { error: { code: "TOO_MANY", message: "Too many attempts. Try again in 15 minutes." } } });
const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));
const password = z.string().min(10, "Use at least 10 characters").max(72, "Use at most 72 characters");

/** A public address could be found by a stranger before the owner signs up, so setup asks for a code only the owner knows. */
const codeRequired = () => Boolean(process.env.SETUP_CODE || process.env.VERCEL);
const digest = (s: string) => createHash("sha256").update(s).digest();
function checkCode(given: string) {
  if (!codeRequired()) return;
  const code = process.env.SETUP_CODE;
  if (!code) throw new AppError(503, "Add SETUP_CODE to this project's Environment Variables on Vercel, then redeploy.", "NO_SETUP_CODE");
  if (!timingSafeEqual(digest(given), digest(code))) throw new AppError(403, "The setup code is wrong. It is the SETUP_CODE you chose in your hosting settings.", "BAD_CODE");
}

authRoutes.get("/status", async (_req, res) => { res.json({ needsSetup: (await User.estimatedDocumentCount()) === 0, needsCode: codeRequired() }); });

/** First run only: creates the owner. Closed for good once any user exists. */
authRoutes.post("/setup", limit, async (req, res) => {
  const b = z.object({ name: text("Name"), email, password, demo: z.boolean().default(false), code: z.string().default("") }).parse(req.body);
  checkCode(b.code.trim());
  const passwordHash = await hashPassword(b.password);
  const user = await transaction(async (tx) => {
    if (await User.exists({}).session(tx)) throw conflict("This app is already set up. Sign in instead.");
    return insert<any>(User, { name: b.name, email: b.email, passwordHash, role: "OWNER" }, tx);
  });
  if (b.demo) await loadDemoData({ id: user.id, name: user.name, role: "OWNER" });
  await startSession(res, user.id);
  res.status(201).json({ name: user.name, email: user.email, role: user.role });
});

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7Z1n0L8xq8m9q3b1w0h5y1mK4c5h5yG";
authRoutes.post("/login", limit, async (req, res) => {
  const b = z.object({ email, password: z.string().min(1, "Enter your password") }).parse(req.body);
  const u = plain(await User.findOne({ email: b.email }).lean());
  const ok = await checkPassword(b.password, u?.passwordHash ?? DUMMY);
  if (!u || !ok) throw new AppError(401, "The email or password is wrong.", "BAD_LOGIN");
  await startSession(res, u.id);
  res.json({ name: u.name, email: u.email, role: u.role });
});
authRoutes.post("/logout", async (req, res) => { await endSession(req, res); res.status(204).end(); });
authRoutes.get("/me", requireUser, (req, res) => { res.json({ name: req.user!.name, email: req.user!.email, role: req.user!.role }); });
authRoutes.post("/password", limit, requireUser, async (req, res) => {
  const b = z.object({ current: z.string(), next: password }).parse(req.body);
  const u = plain(await User.findById(req.user!.id).lean());
  if (!(await checkPassword(b.current, u.passwordHash))) throw badRequest("Your current password is wrong.");
  await User.updateOne({ _id: u.id }, { passwordHash: await hashPassword(b.next) });
  await Session.deleteMany({ userId: u.id });
  await startSession(res, u.id);
  res.status(204).end();
});
