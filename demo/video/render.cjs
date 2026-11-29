/**
 * Renders demo/video/scene.html to MP4, frame by frame.
 *   node demo/video/render.cjs [out.mp4] [--scene scene60.html] [--fps 30] [--from 0] [--to 110] [--stills 2,22,45]
 * Serves the repo root on a local port so fonts, brand masks and screenshots load from their real paths.
 * Requires ffmpeg on PATH and the preinstalled Playwright Chromium.
 */
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "../..");
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = args[0] && !args[0].startsWith("--") ? args[0] : path.join(__dirname, "compintel-pitch.mp4");
const FPS = Number(opt("--fps", 30));
const stills = opt("--stills", "");

const TYPES = { ".html": "text/html", ".png": "image/png", ".woff2": "font/woff2", ".js": "text/javascript", ".css": "text/css" };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${port}/demo/video/${opt("--scene", "scene.html")}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0));
  const duration = await page.evaluate(() => window.DURATION);

  if (stills) {
    for (const s of stills.split(",").map(Number)) {
      await page.evaluate((t) => window.render(t), s);
      await page.screenshot({ path: path.join(path.dirname(out), `still-${String(s).replace(".", "_")}.png`) });
      console.log("still", s);
    }
  } else {
    const from = Number(opt("--from", 0)), to = Math.min(duration, Number(opt("--to", duration)));
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
    const frames = Math.round((to - from) * FPS);
    for (let f = 0; f < frames; f++) {
      await page.evaluate((t) => window.render(t), from + f / FPS);
      const buf = await page.screenshot({ type: "jpeg", quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      if (f % 300 === 0) console.log(`frame ${f}/${frames}`);
    }
    ff.stdin.end();
    await new Promise((r, j) => ff.on("close", (c) => (c === 0 ? r() : j(new Error("ffmpeg " + c)))));
    console.log("wrote", out);
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
