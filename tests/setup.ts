import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Load .env without a dependency (values never printed).
if (fs.existsSync(".env")) {
  for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/compintel_test";
process.env.BLOB_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "oyi-blobs-"));
process.env.ENCRYPTION_KEY ||= Buffer.alloc(32, 7).toString("base64");
process.env.SESSION_SECRET ||= "test-session-secret";
// Tests never call real providers.
process.env.OPENAI_API_KEY = "";
process.env.TOGETHER_API_KEY = "";
process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
