import { expect, test } from "@playwright/test";

/** One end-to-end path: sign in → API key → gateway call (capture) → feedback → trace visible → demo steps 1–3. */
test("capture through the gateway, give feedback, and run the first demo steps", async ({ page, request }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Continue as demo user" }).click();
  await page.waitForURL("**/dashboard");

  await page.goto("/settings");
  await page.getByPlaceholder("Key name, e.g. backend-prod").fill("e2e");
  await page.getByRole("button", { name: "Create key" }).click();
  const key = (await page.locator("code", { hasText: "oyi_test_" }).innerText()).trim();
  expect(key).toMatch(/^oyi_test_[a-f0-9]{32}$/);

  const res = await request.post("/api/v1/chat/completions", {
    headers: { authorization: `Bearer ${key}`, "x-oyi-task": "e2e-task" },
    data: { model: "mock/frontier-sim", messages: [{ role: "user", content: "From: a@b.co\nSubject: x\n\nPlease refund $20.00 for ORD-123456. Thanks." }] },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(JSON.parse(body.choices[0].message.content).category).toBe("refund");
  const traceId = res.headers()["x-oyi-trace-id"]!;
  expect(traceId).toBeTruthy();

  const stream = await request.post("/api/v1/chat/completions", {
    headers: { authorization: `Bearer ${key}`, "x-oyi-task": "e2e-task" },
    data: { model: "mock/frontier-sim", stream: true, messages: [{ role: "user", content: "I can't log in to the iOS app" }] },
  });
  const text = await stream.text();
  expect(text).toContain("chat.completion.chunk");
  expect(text.trim().endsWith("data: [DONE]")).toBe(true);

  const fb = await request.post("/api/v1/feedback", { headers: { authorization: `Bearer ${key}` }, data: { trace_id: traceId, rating: "bad", corrected_output: '{"category":"refund"}' } });
  expect(fb.status()).toBe(200);

  const unauth = await request.post("/api/v1/chat/completions", { headers: { authorization: "Bearer oyi_test_" + "0".repeat(32) }, data: { model: "x", messages: [{ role: "user", content: "hi" }] } });
  expect(unauth.status()).toBe(401);

  await page.goto(`/traces/${traceId}`);
  await expect(page.getByText("[REDACTED_EMAIL]")).toBeVisible();
  await expect(page.getByText("feedback: bad")).toBeVisible();

  await page.goto("/demo");
  for (const step of ["1 · Capture", "2 · Evaluate", "3 · Train"]) {
    const card = page.locator("div.rounded-xl", { hasText: step }).first();
    await card.getByRole("button", { name: /^Run/ }).click();
    await expect(card.getByText("✓")).toBeVisible({ timeout: 60_000 });
  }
  await expect(page.getByRole("cell", { name: /frontier · frontier-sim/ })).toBeVisible();
});
