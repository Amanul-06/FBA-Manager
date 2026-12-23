import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import type { NextFunction, Request, Response } from "express";
import { Session, User } from "../db/models.js";
import { plain } from "../db/repo.js";
import type { Actor } from "../services/common.js";
import { AppError } from "./errors.js";

declare global { namespace Express { interface Request { user?: Actor & { email: string } } } }

export const COOKIE = "fba_session";
const DAYS = 14;
/** Vercel always serves over https. */
export const SECURE = process.env.COOKIE_SECURE === "true" || Boolean(process.env.VERCEL);
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const cookieOptions = () => ({ httpOnly: true, sameSite: "strict" as const, secure: SECURE, path: "/" });

export const hashPassword = (p: string) => bcrypt.hash(p, 12);
export const checkPassword = (p: string, h: string) => bcrypt.compare(p, h);

/** Only a hash of the token is stored, so a leaked database does not give away logins. */
export async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DAYS * 864e5);
  await Session.create({ tokenHash: hash(token), userId, expiresAt });
  res.cookie(COOKIE, token, { ...cookieOptions(), expires: expiresAt });
}
export async function endSession(req: Request, res: Response) {
  const token = req.cookies?.[COOKIE];
  if (typeof token === "string") await Session.deleteOne({ tokenHash: hash(token) });
  res.clearCookie(COOKIE, cookieOptions());
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  const s = typeof token === "string" ? await Session.findOne({ tokenHash: hash(token), expiresAt: { $gt: new Date() } }).lean() : null;
  const u = s ? plain(await User.findById((s as any).userId).lean()) : null;
  if (!u) throw new AppError(401, "Please sign in.", "SIGNED_OUT");
  req.user = { id: u.id, name: u.name, email: u.email, role: u.role };
  // Viewers can look but not change anything.
  if (u.role === "VIEWER" && !["GET", "HEAD"].includes(req.method)) throw new AppError(403, "Your account can only view data.", "FORBIDDEN");
  next();
}
export const requireOwner = (req: Request, _res: Response, next: NextFunction) => {
  if (req.user?.role !== "OWNER") throw new AppError(403, "Only the owner can do this.", "FORBIDDEN");
  next();
};
