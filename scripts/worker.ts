/** Local job worker: the same tick the Vercel Cron route runs, in a loop. Usage: npm run worker */
import fs from "node:fs";
for (const line of fs.existsSync(".env") ? fs.readFileSync(".env", "utf8").split("\n") : []) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
}
const { tick } = await import("../src/lib/services/jobs");
for (;;) {
  const r = await tick({ budgetMs: 20_000 });
  for (const x of r) console.log(new Date().toISOString().slice(11, 19), x.kind, x.result);
  await new Promise((res) => setTimeout(res, r.length ? 200 : 3000));
}
