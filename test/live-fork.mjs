// Checks UndoRegistry against the REAL VOTE and VOTE2 contracts on a local fork of Base.
// Nothing is sent to the real network.   BASE_RPC_URL=... node test/live-fork.mjs
import assert from "node:assert/strict";
import { createTestClient, http, publicActions, walletActions, getContract } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { base } from "viem/chains";
import { compile } from "../scripts/compile.mjs";
import { spawnAnvil } from "../scripts/anvil.mjs";
import { ACCESS_NFT_ABI, FARCASTER_CONTRACTS, undoTypedData } from "../lib/undo.mjs";

const [VOTE, VOTE2] = FARCASTER_CONTRACTS.map((c) => c.accessNft);
const PORT = 8592;
const anvil = spawnAnvil(["--port", String(PORT), "--fork-url", process.env.BASE_RPC_URL ?? "https://mainnet.base.org"]);
const client = createTestClient({ mode: "anvil", chain: base, transport: http(`http://127.0.0.1:${PORT}`, { timeout: 60000 }) }).extend(publicActions).extend(walletActions);
const rejects = (p, name) => assert.rejects(p, (e) => { let t = ""; for (let x = e; x; x = x.cause) t += ` ${x.shortMessage ?? x.message} ${x.data?.errorName ?? ""}`; assert.match(t, new RegExp(name)); return true; });
try {
  for (let i = 0; i < 100; i++) { try { await client.getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  assert.equal(await client.getChainId(), 8453);
  const deployer = privateKeyToAccount(generatePrivateKey());
  await client.setBalance({ address: deployer.address, value: 10n ** 18n });
  const { abi, bytecode } = compile().UndoRegistry;
  const { contractAddress, gasUsed } = await client.waitForTransactionReceipt({ hash: await client.deployContract({ abi, bytecode, account: deployer }) });
  const undo = getContract({ address: contractAddress, abi, client });
  console.log(`deployed on Base fork at ${contractAddress}, deploy gas ${gasUsed}`);

  // real holders: VOTE fids 2, 3, 321301; VOTE2 fids 195494 (holds both) and 274771 (VOTE2 only)
  for (const [label, nft, fids] of [["VOTE", VOTE, [2n, 3n, 321301n, 195494n]], ["VOTE2", VOTE2, [195494n, 274771n]]]) {
    const access = getContract({ address: nft, abi: ACCESS_NFT_ABI, client });
    for (const fid of fids) {
      const holder = await access.read.ownerOf([fid]);
      await rejects(undo.simulate.undo([nft, fid], { account: deployer.address }), "NotTheAcceptingWallet");
      await client.impersonateAccount({ address: holder });
      await client.setBalance({ address: holder, value: 10n ** 18n });
      const r = await client.waitForTransactionReceipt({ hash: await undo.write.undo([nft, fid], { account: holder }) });
      assert.equal(r.status, "success");
      assert.equal(await undo.read.isUndone([nft, fid]), true);
      const tokenId = await undo.read.undoTokenOf([nft, fid]);
      assert.equal((await undo.read.ownerOf([tokenId])).toLowerCase(), holder.toLowerCase());
      console.log(`${label} fid ${fid}: real holder ${holder} undid on fork, Undo #${tokenId}, gas ${r.gasUsed}`);
    }
    assert.equal(await undo.read.undoCount([nft]), BigInt(fids.length));
    // an id with no token has nothing to undo
    await rejects(undo.simulate.undo([nft, 2n ** 200n], { account: deployer.address }), "NoAcceptanceOnRecord");
    // a relayed signature from a key that does not hold the token is refused
    const sig = await deployer.signTypedData(undoTypedData({ chainId: 8453, registry: contractAddress, accessNft: nft, tokenId: 5650n, nonce: 0n, deadline: 2n ** 40n }));
    await rejects(undo.simulate.undoFor([nft, 5650n, 2n ** 40n, sig], { account: deployer.address }), "InvalidSignature|NoAcceptanceOnRecord");
  }
  // VOTE fid 274771 has no first-contract token, so only its VOTE2 acceptance can be undone
  await rejects(undo.simulate.undo([VOTE, 274771n], { account: deployer.address }), "NoAcceptanceOnRecord");
  console.log("live-fork ok");
} finally {
  anvil.kill();
}
