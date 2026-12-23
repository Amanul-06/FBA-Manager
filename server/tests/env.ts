import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
// Tests always use their own database next to the real one, never the real one.
process.env.MONGODB_DB = `${process.env.MONGODB_DB || "fba_manager"}_test`;
