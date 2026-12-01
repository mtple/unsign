// Regenerates the mini app images in web/: icon (1024x1024), splash (200x200), embed (3:2).
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const web = join(dirname(fileURLToPath(import.meta.url)), "../web");
const page = (w, h, big, small) => `<body style="margin:0;width:${w}px;height:${h}px;background:#111;display:flex;flex-direction:column;justify-content:center;padding:0 ${Math.round(w * 0.1)}px;box-sizing:border-box;font-family:ui-monospace,Menlo,monospace">
  <div style="color:#fff;font-weight:700;font-size:${big}px;letter-spacing:-0.03em;line-height:1">UNDO</div>
  ${small ? `<div style="color:#999;font-size:${small}px;margin-top:${Math.round(small * 0.8)}px">signed under protest</div>` : ""}</body>`;
const browser = await chromium.launch();
for (const [file, w, h, big, small] of [["icon.png", 1024, 1024, 300, 62], ["splash.png", 200, 200, 58, 0], ["embed.png", 1200, 800, 300, 56]]) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.setContent(page(w, h, big, small));
  await p.screenshot({ path: join(web, file), omitBackground: false });
  await p.close();
}
await browser.close();
