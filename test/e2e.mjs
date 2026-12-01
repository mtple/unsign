// Drives the real page in a browser against the local playground.
// The "wallet" is a window.ethereum shim that forwards to anvil's unlocked accounts.
//   npm run build && node test/e2e.mjs [screenshot.png]
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { startDev } from "../scripts/dev.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const ALICE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"; // holds the vote for fid 1001
const BOB = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"; // holds the vote for fid 1002

const dev = await startDev();
const browser = await chromium.launch();

async function open(account, scale = 1) {
  const page = await browser.newPage({ viewport: { width: 760, height: 1500 }, deviceScaleFactor: scale });
  page.on("pageerror", (e) => { console.error("page error:", e.message); process.exitCode = 1; });
  await page.addInitScript(({ rpcUrl, account }) => {
    let id = 0;
    window.ethereum = {
      request: async ({ method, params }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
        if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
        const res = await fetch(rpcUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
        }).then((r) => r.json());
        if (res.error) throw Object.assign(new Error(res.error.message), res.error);
        return res.result;
      },
    };
  }, { rpcUrl: dev.rpcUrl, account });
  await page.goto(dev.url);
  return page;
}

const text = (page, id) => page.locator(`#${id}`).innerText();
const until = (page, id, re) => page.waitForFunction(([id, src]) => new RegExp(src).test(document.getElementById(id).innerText), [id, re.source]);
const enterFid = async (page, fid) => { await page.fill("#myFid", String(fid)); await page.locator("#myFid").blur(); };

try {
  // 1. Before connecting, the page names the wallet that accepted. The wrong wallet is refused.
  let page = await open(BOB);
  await enterFid(page, 1001);
  await until(page, "account", /accepted with wallet 0x7099[^]*Connect that wallet/);
  await page.click("#connect");
  await until(page, "account", /but you connected 0x3C44/);
  assert.equal(await page.locator("#undoDirect").isDisabled(), true);
  assert.equal(await page.locator("#signOnly").isDisabled(), true);
  // an id that never accepted has nothing to undo
  await enterFid(page, 4242);
  await until(page, "account", /has not accepted this contract/);
  await page.close();

  // 2. Alice undoes directly and sees it in the checker.
  page = await open(ALICE, process.argv[2] ? 2 : 1);
  await enterFid(page, 1001);
  await page.click("#connect");
  await until(page, "account", /Connected as the wallet that accepted for ID 1001/);
  await page.click("#undoDirect");
  await until(page, "signStatus", /Undone\. ID 1001/);
  await until(page, "results", /UNDONE/);
  const results = await text(page, "results");
  assert.match(results, /first contract\)\s*UNDONE[^]*Accepted with wallet 0x7099[^]*Undo #1, signed by 0x7099/);
  assert.match(results, /second contract\)\s*no undo/);
  await page.click("#undoDirect");
  await until(page, "signStatus", /already been undone/);
  if (process.argv[2]) await page.screenshot({ path: process.argv[2], fullPage: true });
  await page.close();

  // 3. Bob signs for the second contract without gas; Alice relays it; the undo is Bob's.
  page = await open(BOB);
  await page.selectOption("#contract", { index: 1 });
  await enterFid(page, 1002);
  await page.click("#connect");
  await until(page, "account", /Connected as the wallet that accepted for ID 1002/);
  await page.click("#signOnly");
  await until(page, "signStatus", /Signed\. Nothing is onchain yet/);
  const signed = await page.locator("#signed").inputValue();
  assert.equal(JSON.parse(signed).tokenId, "1002");
  await page.close();

  page = await open(ALICE);
  await page.fill("#relayInput", signed);
  await page.click("#relay");
  await until(page, "relayStatus", /Submitted for ID 1002/);
  await until(page, "results", /UNDONE/);
  assert.match(await text(page, "results"), /second contract\)\s*UNDONE[^]*signed by 0x3C44/);
  // replaying the same signed undo is refused
  await page.click("#relay");
  await until(page, "relayStatus", /already been used/);
  // a tampered signed undo (someone else's id) is refused
  await page.fill("#relayInput", JSON.stringify({ ...JSON.parse(signed), tokenId: "1001" }));
  await page.click("#relay");
  await until(page, "relayStatus", /does not match the accepting wallet/);
  await page.close();

  console.log("e2e ok: wrong-wallet refusal, direct undo, gasless sign + relay, replay and tamper refusal");
} finally {
  await browser.close();
  dev.stop();
}
