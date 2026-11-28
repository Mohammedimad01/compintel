/**
 * Seeds the demo organisation end-to-end (SYNTHETIC data; SIMULATED providers unless DEMO_LIVE=true)
 * and prints a gateway API key for it. Usage: npm run seed  [-- --reset]
 */
import fs from "node:fs";
for (const line of fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").split("\n") : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
}

async function main() {
  const { ensureUserAndOrg, createApiKey } = await import("../src/lib/services/orgs");
  const { DEMO_STEPS, resetDemo, runDemoStep } = await import("../src/lib/services/demo");
  const { drain } = await import("../src/lib/services/jobs");
  const { resolveDemoUser } = await import("../src/lib/services/orgs");
  const { db } = await import("../src/lib/db");
  const demo = await resolveDemoUser();
  const orgId = await ensureUserAndOrg(demo.id, demo.email);
  if (process.argv.includes("--reset")) await resetDemo(orgId);
  const upTo = process.argv.find((a) => a.startsWith("--until="))?.split("=")[1];
  for (const s of DEMO_STEPS) {
    const msg = await runDemoStep(orgId, s.id, "seed");
    await db()`insert into audit_log (org_id, actor, action, meta) values (${orgId}, 'seed', 'demo.message', ${db().json({ step: s.id, msg } as never)})`;
    await drain(orgId);
    console.log(`${s.title}: ${msg}`);
    if (upTo === s.id) break;
  }
  const key = await createApiKey(orgId, "seed", "seed");
  console.log(`\nDemo org ready. Gateway key (shown once): ${key}`);
  await db().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
