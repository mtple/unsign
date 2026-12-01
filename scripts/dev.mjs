// Local playground: starts a throwaway chain with a stand-in access NFT, deploys
// UndoRegistry, and serves the web page wired to it on http://localhost:8600.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, dirname, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createTestClient, http, publicActions, walletActions } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { compile } from "./compile.mjs";
import { deployUndoRegistry } from "./deploy.mjs";
import { spawnAnvil } from "./anvil.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const RPC_PORT = Number(process.env.RPC_PORT ?? 8545);
const WEB_PORT = Number(process.env.WEB_PORT ?? 8600);
const rpcUrl = `http://127.0.0.1:${RPC_PORT}`;
// anvil's well-known dev keys: account 0 deploys; accounts 1 and 2 hold votes for these fids.
const DEPLOYER = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const FIDS = { 1001: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", 1002: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" };

export async function startDev() {
  const anvil = spawnAnvil(["--port", String(RPC_PORT)]);
  const client = createTestClient({ mode: "anvil", chain: foundry, transport: http(rpcUrl) }).extend(publicActions).extend(walletActions);
  for (let i = 0; i < 50; i++) {
    try { await client.getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  const account = privateKeyToAccount(DEPLOYER);
  const mock = compile().MockAccessNft;
  const nfts = [];
  for (let i = 0; i < 2; i++) {
    const hash = await client.deployContract({ ...mock, account });
    const { contractAddress } = await client.waitForTransactionReceipt({ hash });
    nfts.push(contractAddress);
    for (const [fid, holder] of Object.entries(FIDS)) {
      await client.waitForTransactionReceipt({
        hash: await client.writeContract({ address: contractAddress, abi: mock.abi, functionName: "mint", args: [holder, BigInt(fid)], account }),
      });
    }
  }
  const { address: undoRegistry } = await deployUndoRegistry({ rpcUrl, privateKey: DEPLOYER });

  const config = {
    chainId: foundry.id, chainName: "Local test chain", rpcUrl, explorer: null, undoRegistry,
    contracts: [
      { name: "Example vote (first contract)", accessNft: nfts[0], tokenIdLabel: "Your Farcaster ID (fid)" },
      { name: "Example code (second contract)", accessNft: nfts[1], tokenIdLabel: "Your Farcaster ID (fid)" },
    ],
  };
  const types = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png" };
  const server = createServer((req, res) => {
    const path = normalize(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
    try {
      const body = path === "config.js" ? `window.UNDO_CONFIG = ${JSON.stringify(config)};` : readFileSync(join(root, "web", path));
      res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise((r) => server.listen(WEB_PORT, r));
  return { config, rpcUrl, url: `http://localhost:${WEB_PORT}`, stop: () => { server.close(); anvil.kill(); } };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dev = await startDev();
  console.log(`Undo playground: ${dev.url}\n  chain ${dev.rpcUrl}  registry ${dev.config.undoRegistry}`);
  console.log(`  test wallets holding votes: ${JSON.stringify(FIDS)}`);
}
