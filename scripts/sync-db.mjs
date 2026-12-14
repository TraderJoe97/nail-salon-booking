import { execSync } from "node:child_process";

const dbUrl = (process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "").trim();

if (!dbUrl || !dbUrl.startsWith("postgres")) {
  console.log("[sync-db] No Postgres DATABASE_URL configured; skipping schema push & seed (Demo Mode).");
  process.exit(0);
}

console.log("[sync-db] Pushing Drizzle schema to Postgres...");
execSync("npx --no-install drizzle-kit push --force", { stdio: "inherit" });

console.log("[sync-db] Running idempotent salon seed...");
execSync("npx --no-install tsx src/db/seed.ts", { stdio: "inherit" });

console.log("[sync-db] Database schema & seed are up to date.");
