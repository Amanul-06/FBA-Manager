import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import multer from "multer";
import { ZodError } from "zod";
import { requireUser } from "./lib/auth.js";
import { AppError } from "./lib/errors.js";
import { adminRoutes } from "./routes/admin.js";
import { authRoutes } from "./routes/auth.js";
import { dataRoutes } from "./routes/data.js";
import { readRoutes } from "./routes/read.js";
import { dailySnapshot } from "./services/backup.js";

export function createApp() {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: { directives: { "style-src": ["'self'", "'unsafe-inline'"], "img-src": ["'self'", "data:"], "upgrade-insecure-requests": null } }, strictTransportSecurity: process.env.COOKIE_SECURE === "true" }));
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  app.use("/api/auth", authRoutes);
  app.use("/api", requireUser);
  app.use("/api", async (req, _res, next) => {
    if (req.method !== "GET") await dailySnapshot().catch((e) => console.error("Daily snapshot failed:", e.message));
    next();
  });
  app.use("/api", readRoutes, dataRoutes, adminRoutes);
  app.use("/api", () => { throw new AppError(404, "This address does not exist.", "NOT_FOUND"); });

  const web = join(dirname(fileURLToPath(import.meta.url)), "../../client/dist");
  if (existsSync(web)) {
    app.use(express.static(web));
    app.get(/.*/, (_req, res) => { res.sendFile(join(web, "index.html")); });
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const i of err.issues) fields[i.path.join(".")] ??= i.message;
      return void res.status(400).json({ error: { code: "INVALID", message: Object.values(fields)[0] ?? "Check the form.", fields } });
    }
    if (err instanceof AppError) return void res.status(err.status).json({ error: { code: err.code, message: err.message } });
    if (err instanceof multer.MulterError) return void res.status(400).json({ error: { code: "UPLOAD", message: "The file is too large or could not be uploaded." } });
    if (err?.code === 11000) return void res.status(409).json({ error: { code: "DUPLICATE", message: "A record with this reference already exists." } });
    if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") return void res.status(400).json({ error: { code: "INVALID", message: "The request could not be read." } });
    console.error(err);
    res.status(500).json({ error: { code: "SERVER", message: "Something went wrong and nothing was saved. Try again." } });
  });
  return app;
}
