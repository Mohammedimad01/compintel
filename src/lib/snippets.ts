/** Copy-paste adoption snippets: the only change is baseURL + key. */
export function snippets(base: string) {
  return {
    node: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${base}/api/v1",          // ← the only change
  apiKey: process.env.OYI_API_KEY,     // oyi_test_...
  defaultHeaders: { "x-oyi-task": "support-triage" },
});

const r = await client.chat.completions.create({
  model: "gpt-5-mini",                 // your frontier model; we route + capture
  messages: [{ role: "user", content: "Ticket: I was charged twice..." }],
});`,
    python: `import os
from openai import OpenAI

client = OpenAI(
    base_url="${base}/api/v1",        # ← the only change
    api_key=os.environ["OYI_API_KEY"], # oyi_test_...
    default_headers={"x-oyi-task": "support-triage"},
)

r = client.chat.completions.create(
    model="gpt-5-mini",
    messages=[{"role": "user", "content": "Ticket: I was charged twice..."}],
)`,
    curl: `curl ${base}/api/v1/chat/completions \\
  -H "Authorization: Bearer $OYI_API_KEY" -H "x-oyi-task: support-triage" \\
  -H "content-type: application/json" \\
  -d '{"model":"mock/frontier-sim","messages":[{"role":"user","content":"I want my money back for ORD-123456"}]}'`,
  };
}
