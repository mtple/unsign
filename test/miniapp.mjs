// Runs the page as a mini app: inside an iframe of a stand-in Farcaster client that
// speaks the real host protocol (via @farcaster/miniapp-host). Checks that the page
// detects the client, takes the fid and wallet from it, and can undo and sign.
//   npm run build && node test/miniapp.mjs [screenshot.png]
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { startDev } from "../scripts/dev.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"; // holds the votes for fid 1001

const hostJs = (await build({ entryPoints: [new URL("./harness/host.js", import.meta.url).pathname], bundle: true, format: "iife", write: false, logLevel: "silent" })).outputFiles[0].text;
const dev = await startDev();
const browser = await chromium.launch();
const CLIENT_PORT = 8601;
let client;
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 900 }, deviceScaleFactor: process.argv[2] ? 2 : 1 });
  page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
  const harness = { appUrl: dev.url + "/", rpcUrl: dev.rpcUrl, account: ALICE, fid: 1001 };
  // The stand-in client is served from its own local origin (another port), like a real client would be.
  const html = `<!doctype html><body style="margin:0"><iframe id="app" style="border:0;width:100vw;height:100vh"></iframe><script>window.HARNESS=${JSON.stringify(harness)}</script><script src="/host.js"></script></body>`;
  client = createServer((req, res) => (req.url === "/host.js" ? res.writeHead(200, { "content-type": "text/javascript" }).end(hostJs) : res.writeHead(200, { "content-type": "text/html" }).end(html)));
  await new Promise((r) => client.listen(CLIENT_PORT, r));
  page.on("console", (m) => m.type() === "error" && console.log("console error:", m.text().slice(0, 300)));
  page.on("requestfailed", (r) => console.log("request failed:", r.url().slice(0, 120), r.failure()?.errorText));
  await page.goto(`http://localhost:${CLIENT_PORT}/`);
  const app = page.frameLocator("#app");
  const until = (id, re) => app.locator(`#${id}`).filter({ hasText: re }).waitFor({ timeout: 20000 });

  // The page recognised the client: fid and wallet came from it, with no clicks.
  await until("account", /Connected as the wallet that accepted for ID 1001/);
  assert.equal(await app.locator("#myFid").inputValue(), "1001");
  assert.equal(await app.locator("body").getAttribute("class"), "miniapp");
  const calls = await page.evaluate(() => window.hostCalls);
  assert.ok(calls.ready >= 1, "sdk.actions.ready() must reach the client so the splash screen hides");
  assert.ok(calls.methods.includes("eth_requestAccounts"), "the wallet must be the client's");
  await until("results", /first contract\)\s*no undo/);

  // Sign-only goes through the client's wallet as typed data.
  await app.locator("#signOnly").click();
  await until("signStatus", /Signed\. Nothing is onchain yet/);
  assert.ok((await page.evaluate(() => window.hostCalls.methods)).includes("eth_signTypedData_v4"));
  const signed = JSON.parse(await app.locator("#signed").inputValue());
  assert.equal(signed.tokenId, "1001");

  // Undo onchain through the client's wallet.
  await app.locator("#undoDirect").click();
  await until("signStatus", /Undone\. ID 1001/);
  await until("results", /first contract\)\s*UNDONE/);
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
  console.log("miniapp ok: client detected, fid and wallet from client, ready() sent, typed-data signing and onchain undo through the client wallet");
} finally {
  await browser.close();
  client?.close();
  dev.stop();
}
