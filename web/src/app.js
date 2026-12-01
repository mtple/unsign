import { createPublicClient, createWalletClient, custom, http, defineChain, getAddress, isAddressEqual } from "viem";
import { sdk } from "@farcaster/miniapp-sdk";
import { STATEMENT, ACCESS_NFT_ABI, undoTypedData } from "../../lib/undo.mjs";
import artifact from "../../artifacts/UndoRegistry.json";

const cfg = window.UNDO_CONFIG;
const $ = (id) => document.getElementById(id);
const abi = artifact.abi;

const chain = defineChain({
  id: cfg.chainId,
  name: cfg.chainName,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [cfg.rpcUrl] } },
});
const reader = createPublicClient({ chain, transport: http(cfg.rpcUrl) });
const contracts = (cfg.contracts ?? []).map((c) => ({ ...c, accessNft: getAddress(c.accessNft) }));

let wallet = null; // { client, address }
let host = null; // { fid, provider } when running as a mini app inside a Farcaster client

/** Inside a Farcaster client the SDK hands us the user's fid and their Farcaster wallet. */
async function detectHost() {
  try {
    if (!(await sdk.isInMiniApp())) return null;
    const context = await sdk.context;
    const provider = await sdk.wallet.getEthereumProvider();
    return provider ? { fid: context?.user?.fid, provider } : null;
  } catch {
    return null;
  }
}

function say(el, text, kind = "") {
  el.className = `status ${kind}`;
  el.textContent = text;
}

function errorName(e) {
  for (let x = e; x; x = x.cause) if (x.data?.errorName) return x.data.errorName;
}

function fail(el, e) {
  const friendly = {
    AlreadyUndone: "This acceptance has already been undone.",
    NoAcceptanceOnRecord: "There is no acceptance on record for that ID, so there is nothing to undo.",
    NotTheAcceptingWallet: "This wallet is not the one that holds the acceptance.",
    InvalidSignature: "The signature does not match the accepting wallet, or it has already been used.",
    SignatureExpired: "This signed undo has expired. Sign a new one.",
    NothingToRetract: "There is no undo to retract.",
  }[errorName(e)];
  say(el, friendly ?? e?.shortMessage ?? e?.message ?? String(e), "err");
}

const selected = () => contracts[$("contract").selectedIndex];
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;

function ready() {
  const problems = [];
  if (!cfg.undoRegistry) problems.push("The Undo registry is not deployed yet (undoRegistry is empty in config.js).");
  if (!contracts.length) problems.push("No social contracts are listed (contracts is empty in config.js).");
  $("setup").hidden = !problems.length;
  $("setup").textContent = problems.join(" ");
  return !problems.length;
}

/** The wallet that holds the acceptance (e.g. VOTE token #fid), or null if there is none. */
async function holderOf(c, tokenId) {
  try {
    return await reader.readContract({ address: c.accessNft, abi: ACCESS_NFT_ABI, functionName: "ownerOf", args: [tokenId] });
  } catch {
    return null;
  }
}

function myTokenId() {
  const v = $("myFid").value.trim();
  return /^\d+$/.test(v) ? BigInt(v) : null;
}

/** Works out whether the connected wallet may undo, and says why not. */
async function refresh() {
  const el = $("account");
  $("undoDirect").disabled = $("signOnly").disabled = true;
  const c = selected();
  const tokenId = myTokenId();
  if (!c || tokenId === null) return say(el, wallet ? `Connected: ${wallet.address}` : "");
  const holder = await holderOf(c, tokenId);
  if (!holder) return say(el, `ID ${tokenId} has not accepted this contract, so there is nothing to undo.`, "err");
  if (!wallet) return say(el, `ID ${tokenId} accepted with wallet ${holder}. Connect that wallet to undo.`);
  if (!isAddressEqual(holder, wallet.address)) {
    return say(el, `ID ${tokenId} accepted with wallet ${holder}, but you connected ${short(wallet.address)}. Switch to the accepting wallet.`, "err");
  }
  say(el, `Connected as the wallet that accepted for ID ${tokenId} (${wallet.address}).`, "ok");
  if (ready()) $("undoDirect").disabled = $("signOnly").disabled = false;
}

async function connect() {
  try {
    const provider = host?.provider ?? window.ethereum;
    if (!provider) throw new Error("No wallet found. Open this in the Farcaster app, or in a browser with an Ethereum wallet.");
    const client = createWalletClient({ chain, transport: custom(provider) });
    const [address] = await client.requestAddresses();
    if (!address) throw new Error("The wallet did not share an address.");
    try {
      await client.switchChain({ id: chain.id });
    } catch {
      await client.addChain({ chain }).catch(() => {});
    }
    wallet = { client, address };
    await refresh();
  } catch (e) {
    fail($("account"), e);
  }
}

async function submit(el, functionName, args) {
  await reader.simulateContract({ address: cfg.undoRegistry, abi, functionName, args, account: wallet.address });
  say(el, "Confirm in your wallet…");
  const hash = await wallet.client.writeContract({ address: cfg.undoRegistry, abi, functionName, args, account: wallet.address });
  say(el, `Waiting for confirmation… ${hash}`);
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Transaction failed: ${hash}`);
  return hash;
}

async function undoDirect() {
  const el = $("signStatus");
  try {
    const c = selected();
    const tokenId = myTokenId();
    const hash = await submit(el, "undo", [c.accessNft, tokenId]);
    say(el, `Undone. ID ${tokenId} is on record against “${c.name}”. Transaction ${hash}`, "ok");
    $("fid").value = String(tokenId);
    check();
  } catch (e) {
    fail(el, e);
  }
}

async function signOnly() {
  const el = $("signStatus");
  try {
    const c = selected();
    const tokenId = myTokenId();
    const nonce = await reader.readContract({ address: cfg.undoRegistry, abi, functionName: "nonces", args: [wallet.address] });
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 30 * 24 * 3600);
    say(el, "Review the statement in your wallet and sign…");
    const signature = await wallet.client.signTypedData({
      account: wallet.address,
      ...undoTypedData({ chainId: chain.id, registry: cfg.undoRegistry, accessNft: c.accessNft, tokenId, nonce, deadline }),
    });
    const out = { accessNft: c.accessNft, tokenId: String(tokenId), deadline: String(deadline), signature };
    $("signed").hidden = false;
    $("signed").value = JSON.stringify(out, null, 2);
    say(el, "Signed. Nothing is onchain yet: hand this to anyone to submit within 30 days, or paste it below yourself.", "ok");
  } catch (e) {
    fail(el, e);
  }
}

async function relay() {
  const el = $("relayStatus");
  try {
    const { accessNft, tokenId, deadline, signature } = JSON.parse($("relayInput").value);
    if (!wallet) await connect();
    if (!wallet) return;
    const hash = await submit(el, "undoFor", [getAddress(accessNft), BigInt(tokenId), BigInt(deadline), signature]);
    say(el, `Submitted for ID ${tokenId}. Transaction ${hash}`, "ok");
    $("fid").value = String(tokenId);
    check();
  } catch (e) {
    fail(el, e);
  }
}

async function check() {
  const el = $("checkStatus");
  const list = $("results");
  list.replaceChildren();
  try {
    if (!ready()) return;
    const v = $("fid").value.trim();
    if (!/^\d+$/.test(v)) return say(el, "Enter a numeric ID.", "err");
    const tokenId = BigInt(v);
    say(el, "");
    for (const c of contracts) {
      const [holder, undoTokenId] = await Promise.all([
        holderOf(c, tokenId),
        reader.readContract({ address: cfg.undoRegistry, abi, functionName: "undoTokenOf", args: [c.accessNft, tokenId] }),
      ]);
      const li = document.createElement("li");
      li.append(c.name);
      const badge = document.createElement("span");
      badge.className = `badge ${undoTokenId ? "yes" : "no"}`;
      badge.textContent = undoTokenId ? "UNDONE" : "no undo";
      li.append(badge);
      const detail = document.createElement("div");
      detail.className = "muted";
      let text = holder ? `Accepted with wallet ${holder}.` : "No acceptance on record.";
      if (undoTokenId) {
        const r = await reader.readContract({ address: cfg.undoRegistry, abi, functionName: "undoRecord", args: [undoTokenId] });
        text += ` Undo #${undoTokenId}, signed by ${r.signer} on ${new Date(Number(r.timestamp) * 1000).toISOString().slice(0, 10)}.`;
      }
      detail.textContent = text;
      li.append(detail);
      list.append(li);
    }
  } catch (e) {
    fail(el, e);
  }
}

async function init() {
  $("statement").textContent = STATEMENT;
  for (const c of contracts) $("contract").append(new Option(c.name));
  const showContract = () => {
    const c = selected();
    $("contractId").textContent = c ? `access NFT ${c.accessNft}` : "";
    $("myFidLabel").textContent = c?.tokenIdLabel ?? "Your ID";
  };
  $("contract").addEventListener("change", () => (showContract(), refresh()));
  $("myFid").addEventListener("change", refresh);
  showContract();
  ready();
  $("connect").addEventListener("click", connect);
  $("undoDirect").addEventListener("click", undoDirect);
  $("signOnly").addEventListener("click", signOnly);
  $("relay").addEventListener("click", relay);
  $("check").addEventListener("click", check);

  host = await detectHost();
  if (host) {
    document.body.classList.add("miniapp");
    if (host.fid) $("myFid").value = $("fid").value = String(host.fid);
    $("connect").textContent = "Reconnect Farcaster wallet";
    await sdk.actions.ready().catch(() => {});
    await connect();
    if (host.fid && ready()) check();
  }
}

init();
