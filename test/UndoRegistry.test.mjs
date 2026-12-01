import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTestClient, http, publicActions, walletActions, getContract } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { foundry } from "viem/chains";
import { compile } from "../scripts/compile.mjs";
import { spawnAnvil } from "../scripts/anvil.mjs";
import { undoTypedData, STATEMENT } from "../lib/undo.mjs";

const PORT = 8591;
// anvil's well-known dev keys
const KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
];
const [relayer, alice, bob] = KEYS.map((k) => privateKeyToAccount(k));
const ALICE_FID = 1001n;
const BOB_FID = 1002n;

let anvil, client, vote, vote2, undo, artifacts;

const farFuture = () => BigInt(Math.floor(Date.now() / 1000) + 3600);

async function deploy(name, args = []) {
  const { abi, bytecode } = artifacts[name];
  const hash = await client.deployContract({ abi, bytecode, args, account: relayer });
  const { contractAddress } = await client.waitForTransactionReceipt({ hash });
  return getContract({ address: contractAddress, abi, client });
}

async function send(promise) {
  const receipt = await client.waitForTransactionReceipt({ hash: await promise });
  assert.equal(receipt.status, "success");
  return receipt;
}

async function signUndo(account, nft, tokenId, overrides = {}) {
  const nonce = await undo.read.nonces([overrides.nonceOf ?? account.address]);
  const deadline = overrides.deadline ?? farFuture();
  const data = undoTypedData({ chainId: foundry.id, registry: undo.address, accessNft: nft.address, tokenId, nonce, deadline });
  if (overrides.statement) data.message.statement = overrides.statement;
  return { deadline, signature: await account.signTypedData(data) };
}

const rejects = (promise, errorName) =>
  assert.rejects(promise, (e) => {
    let text = "";
    for (let err = e; err; err = err.cause) text += ` ${err.name} ${err.shortMessage ?? err.message} ${err.data?.errorName ?? ""}`;
    assert.match(text, new RegExp(errorName));
    return true;
  });

before(async () => {
  artifacts = compile();
  anvil = spawnAnvil(["--port", String(PORT)]);
  client = createTestClient({ mode: "anvil", chain: foundry, transport: http(`http://127.0.0.1:${PORT}`) })
    .extend(publicActions)
    .extend(walletActions);
  for (let i = 0; i < 50; i++) {
    try {
      await client.getBlockNumber();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  vote = await deploy("MockAccessNft");
  vote2 = await deploy("MockAccessNft");
  undo = await deploy("UndoRegistry");
  for (const nft of [vote, vote2]) {
    await send(nft.write.mint([alice.address, ALICE_FID], { account: relayer }));
    await send(nft.write.mint([bob.address, BOB_FID], { account: relayer }));
  }
});

after(() => anvil?.kill());

test("the statement matches between JS and Solidity", async () => {
  assert.equal(await undo.read.STATEMENT(), STATEMENT);
});

test("a relayer can submit an undo signed by the vote holder; the holder gets the NFT", async () => {
  const { deadline, signature } = await signUndo(alice, vote, ALICE_FID);
  await send(undo.write.undoFor([vote.address, ALICE_FID, deadline, signature], { account: relayer }));

  assert.equal(await undo.read.isUndone([vote.address, ALICE_FID]), true);
  assert.equal(await undo.read.isUndone([vote2.address, ALICE_FID]), false);
  assert.equal(await undo.read.isUndone([vote.address, BOB_FID]), false);
  const tokenId = await undo.read.undoTokenOf([vote.address, ALICE_FID]);
  assert.equal(await undo.read.ownerOf([tokenId]), alice.address);
  assert.equal(await undo.read.undoCount([vote.address]), 1n);
  const record = await undo.read.undoRecord([tokenId]);
  assert.equal(record.accessNft.toLowerCase(), vote.address.toLowerCase());
  assert.equal(record.accessTokenId, ALICE_FID);
  assert.equal(record.signer, alice.address);
});

test("token metadata is onchain, valid JSON, and names the acceptance", async () => {
  const tokenId = await undo.read.undoTokenOf([vote.address, ALICE_FID]);
  const uri = await undo.read.tokenURI([tokenId]);
  const meta = JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString());
  assert.equal(meta.description, STATEMENT);
  assert.equal(meta.attributes[0].value, vote.address.toLowerCase());
  assert.equal(meta.attributes[1].value, "1001");
  assert.match(Buffer.from(meta.image.split(",")[1], "base64").toString(), /#1001/);
});

test("the same undo cannot be made twice, and a used signature cannot be replayed", async () => {
  const again = await signUndo(alice, vote, ALICE_FID);
  await rejects(undo.simulate.undoFor([vote.address, ALICE_FID, again.deadline, again.signature]), "AlreadyUndone");

  // the second contract is undone separately: sign, submit, retract, try to replay
  const v2 = await signUndo(alice, vote2, ALICE_FID);
  await send(undo.write.undoFor([vote2.address, ALICE_FID, v2.deadline, v2.signature], { account: relayer }));
  assert.equal(await undo.read.isUndone([vote2.address, ALICE_FID]), true);
  await send(undo.write.retract([vote2.address, ALICE_FID], { account: alice }));
  await rejects(undo.simulate.undoFor([vote2.address, ALICE_FID, v2.deadline, v2.signature]), "InvalidSignature");
});

test("signatures from the wrong wallet, for the wrong token or contract, or past the deadline are refused", async () => {
  // Bob signs for Alice's token
  const byBob = await signUndo(bob, vote2, ALICE_FID, { nonceOf: alice.address });
  await rejects(undo.simulate.undoFor([vote2.address, ALICE_FID, byBob.deadline, byBob.signature]), "InvalidSignature");

  const forBob = await signUndo(bob, vote, BOB_FID);
  // Bob's signature reused on Alice's token, and on the other contract
  await rejects(undo.simulate.undoFor([vote2.address, ALICE_FID, forBob.deadline, forBob.signature]), "InvalidSignature");
  await rejects(undo.simulate.undoFor([vote2.address, BOB_FID, forBob.deadline, forBob.signature]), "InvalidSignature");

  const expired = await signUndo(bob, vote, BOB_FID, { deadline: 1n });
  await rejects(undo.simulate.undoFor([vote.address, BOB_FID, 1n, expired.signature]), "SignatureExpired");

  const altered = await signUndo(bob, vote, BOB_FID, { statement: "I love this contract" });
  await rejects(undo.simulate.undoFor([vote.address, BOB_FID, altered.deadline, altered.signature]), "InvalidSignature");
});

test("with no acceptance on record there is nothing to undo", async () => {
  const stranger = privateKeyToAccount(generatePrivateKey());
  const sig = await signUndo(stranger, vote, 9999n);
  await rejects(undo.simulate.undoFor([vote.address, 9999n, sig.deadline, sig.signature]), "NoAcceptanceOnRecord");
  await rejects(undo.simulate.undo([vote.address, 9999n], { account: bob }), "NoAcceptanceOnRecord");
  // an address that is not an NFT contract at all
  await rejects(undo.simulate.undo([stranger.address, BOB_FID], { account: bob }), "NoAcceptanceOnRecord");
  await rejects(undo.simulate.undo([undo.address, 424242n], { account: bob }), "NoAcceptanceOnRecord");
});

test("the vote holder can undo directly; nobody else can undo for them", async () => {
  await rejects(undo.simulate.undo([vote.address, BOB_FID], { account: alice }), "NotTheAcceptingWallet");
  await send(undo.write.undo([vote.address, BOB_FID], { account: bob }));
  assert.equal(await undo.read.isUndone([vote.address, BOB_FID]), true);
  assert.equal(await undo.read.undoCount([vote.address]), 2n);
});

test("the Undo NFT is soulbound", async () => {
  const tokenId = await undo.read.undoTokenOf([vote.address, BOB_FID]);
  await rejects(undo.simulate.transferFrom([bob.address, relayer.address, tokenId], { account: bob }), "Soulbound");
});

test("the undo outlives the access NFT: if the operator burns the vote, the undo stays", async () => {
  await send(vote.write.burn([BOB_FID], { account: relayer }));
  assert.equal(await undo.read.isUndone([vote.address, BOB_FID]), true);
});

test("retract burns the token and clears the record; only the signer can", async () => {
  await rejects(undo.simulate.retract([vote.address, BOB_FID], { account: relayer }), "NothingToRetract");
  const tokenId = await undo.read.undoTokenOf([vote.address, BOB_FID]);
  await send(undo.write.retract([vote.address, BOB_FID], { account: bob }));
  assert.equal(await undo.read.isUndone([vote.address, BOB_FID]), false);
  assert.equal(await undo.read.undoCount([vote.address]), 1n);
  await rejects(undo.read.ownerOf([tokenId]), "ERC721NonexistentToken");
  await rejects(undo.simulate.retract([vote.address, BOB_FID], { account: bob }), "NothingToRetract");
});

test("a smart-wallet vote holder can sign (ERC-1271)", async () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const wallet = await deploy("MockSmartWallet", [owner.address]);
  const fid = 2000n;
  await send(vote.write.mint([wallet.address, fid], { account: relayer }));
  const { deadline, signature } = await signUndo(owner, vote, fid, { nonceOf: wallet.address });
  await send(undo.write.undoFor([vote.address, fid, deadline, signature], { account: relayer }));
  assert.equal(
    (await undo.read.ownerOf([await undo.read.undoTokenOf([vote.address, fid])])).toLowerCase(),
    wallet.address.toLowerCase(),
  );
});
