/** One-time local setup: .env with fresh random secrets (if missing), local Postgres, migrations. */
import crypto from "node:crypto";
import fs from "node:fs";
import { execSync } from "node:child_process";

if (!fs.existsSync(".env")) {
  const s = fs.readFileSync(".env.example", "utf8")
    .replace(/^ENCRYPTION_KEY=$/m, `ENCRYPTION_KEY=${crypto.randomBytes(32).toString("base64")}`)
    .replace(/^SESSION_SECRET=$/m, `SESSION_SECRET=${crypto.randomBytes(24).toString("hex")}`)
    .replace(/^CRON_SECRET=$/m, `CRON_SECRET=${crypto.randomBytes(16).toString("hex")}`);
  fs.writeFileSync(".env", s, { mode: 0o600 });
  console.log("created .env with fresh secrets");
}
if (!process.argv.includes("--no-db")) execSync("bash scripts/db-local.sh", { stdio: "inherit" });
execSync("npx tsx scripts/migrate.ts", { stdio: "inherit" });
console.log("\nNext: npm run dev  →  http://localhost:3000  →  'Continue as demo user'");
