// Renders the intro film's frames. usage: node shoot-film.mjs <outdir> <frame,frame,...|from-to[/step[+offset]]> [w] [h] [samples]
import { createRequire } from "module";
import fs from "fs";
import path from "path";
const ROOT = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(path.join(ROOT, "../../package.json"));
const { chromium } = require("@playwright/test");
const [, , out, spec, w = "1280", h = "720", samples = "0"] = process.argv;
fs.mkdirSync(out, { recursive: true });
let frames;
const range = /^(\d+)-(\d+)(?:\/(\d+)(?:\+(\d+))?)?$/.exec(spec);
if (range) {
  const [a, b, step, off] = [range[1], range[2], range[3] ?? 1, range[4] ?? 0].map(Number);
  frames = [];
  for (let i = a + off; i <= b; i += step) frames.push(i);
} else frames = spec.split(",").map(Number);
const b = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const p = await b.newPage({ viewport: { width: 1300, height: 1100 } });
p.on("pageerror", (e) => console.log("ERR", e.message));
p.on("console", (m) => m.type() === "error" && console.log("LOG", m.text().slice(0, 600)));
await p.route("http://art.local/**", (r) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname));
  if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
  r.fulfill({
    status: 200,
    body: fs.readFileSync(f),
    contentType: f.endsWith(".js") ? "text/javascript" : "text/html",
  });
});
await p.goto(`http://art.local/index.html?film=1&w=${w}&h=${h}&exp=1.05`);
await p.waitForFunction(() => window.done, null, { timeout: 170000 });
for (const f of frames) {
  const file = path.join(out, `f${String(f).padStart(4, "0")}.png`);
  if (fs.existsSync(file)) continue;
  const t0 = Date.now();
  const url = await p.evaluate(([f, s]) => window.shoot(f, 30, s), [f, Number(samples)]);
  fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
  if (process.env.TIMES) console.log(f, Date.now() - t0, "ms");
}
await b.close();
