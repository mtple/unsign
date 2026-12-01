// Deploys UndoRegistry. Defaults to Base, where the VOTE token lives.
//   PRIVATE_KEY=0x... [RPC_URL=...] node scripts/deploy.mjs
import { createWalletClient, createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { compile } from "./compile.mjs";

export async function deployUndoRegistry({ rpcUrl, privateKey }) {
  const { abi, bytecode } = compile().UndoRegistry;
  const account = privateKeyToAccount(privateKey);
  const transport = http(rpcUrl);
  const reader = createPublicClient({ transport });
  const chainId = await reader.getChainId();
  const chain = { id: chainId, name: `chain-${chainId}`, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } };
  const wallet = createWalletClient({ account, chain, transport });
  const hash = await wallet.deployContract({ abi, bytecode });
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`Deployment failed: ${hash}`);
  return { address: receipt.contractAddress, chainId, hash };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { PRIVATE_KEY, RPC_URL = process.env.BASE_RPC_URL ?? "https://mainnet.base.org" } = process.env;
  if (!PRIVATE_KEY) throw new Error("Set PRIVATE_KEY to the deployer's key");
  const out = await deployUndoRegistry({ rpcUrl: RPC_URL, privateKey: PRIVATE_KEY });
  console.log(`UndoRegistry deployed on chain ${out.chainId} at ${out.address}\n  tx ${out.hash}`);
  console.log(`Now set undoRegistry: "${out.address}" in web/config.js`);
}
