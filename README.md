# Unsign

An onchain counter-signature ("Undo") for social contracts an app made you sign.
It runs as a Farcaster mini app and as a plain web page.

![The Undo page](docs/screenshot.png)

## What it mirrors

The Network School Farcaster client has two social contracts on Base (read from
the chain on 1 Dec 2026):

| | VOTE (first) | VOTE2 (second) |
| --- | --- | --- |
| Name | Network School Farcaster client | Network Code |
| Address | `0x4ecfEd276c566AeB49Da1f3A888E8Dbb7263028D` | `0x7c94BAD60B8758A367EF615E141d497346e8c344` |
| Deployed | 14 Oct 2026 | 6 Nov 2026, opened to users 28 Nov |
| Upgradeable | no | yes (proxy) |
| Signed message | `OptIn(fid, to, deadline, generation, agreement)` | `Mint(fid, seriesId, contentHash, to, deadline, generation)` |
| Terms named by | IPFS id | hash of three short strings, one of which is a hash of the terms; it has changed since launch |

Both work the same way, and the Undo mirrors it:

| | The acceptance | The undo |
| --- | --- | --- |
| Chain | Base | Base |
| Signed by | the account's Farcaster wallet, EIP-712 | the same wallet, EIP-712 |
| Who vouches the wallet speaks for the account | the operator, with a second signature | nobody: the contract checks that the wallet holds the access NFT |
| Put onchain by | the operator's relayer | anyone, or the signer directly |
| Record | non-transferable NFT, token id = Farcaster id | non-transferable Undo NFT naming that NFT and id |

An Undo targets the acceptance (access NFT + Farcaster id), not a version of the
text: neither contract records onchain which terms an account signed. A further
contract is one more entry in `web/config.js`, with no new deployment.

## What an Undo is not

It is a statement, not a switch. It does not burn the access NFT, the app still
sees the acceptance and can still enforce its rules, and it does not cancel any
legal agreement. It says, verifiably: *I accepted only because access required
it, and I do not stand behind that acceptance.*

## Try it locally

```bash
npm install
```

```bash
npm test
```

```bash
npm run dev
```

`npm run dev` starts a throwaway chain with two stand-in access NFTs and serves
the page at http://localhost:8600.

Further checks:

- `npm run test:browser` drives the page in a real browser, first as a plain web
  page and then as a mini app inside a stand-in Farcaster client built on
  Farcaster's own host package.
- `BASE_RPC_URL=... npm run test:fork` runs the registry against the real VOTE
  and VOTE2 contracts on a local fork of Base. Nothing is sent to the real
  network.

## The mini app

Inside a Farcaster client the page takes the user's Farcaster ID and Farcaster
wallet from the client, so there is nothing to type and no key to export. In a
normal browser it falls back to whatever wallet the browser has.

`miniapp.json` holds the app's name, description and domain signature.
`npm run site` builds the hostable site into `dist/`, including the
`fc:miniapp` embed tag and `/.well-known/farcaster.json`.

## Going live

1. Deploy the registry to Base (needs a funded deployer key):

   ```bash
   PRIVATE_KEY=0x... npm run deploy
   ```

2. Put the printed address in `web/config.js` as `undoRegistry`.
3. Choose where the site will live and put that address in `miniapp.json` as
   `siteUrl`.
4. In Farcaster's developer tools, sign the domain with your Farcaster account
   and paste the three values into `accountAssociation` in `miniapp.json`.
5. Build and host `dist/`:

   ```bash
   npm run site
   ```

## Layout

| Path | What it is |
| --- | --- |
| `contracts/UndoRegistry.sol` | The registry and the soulbound Undo NFT |
| `lib/undo.mjs` | The EIP-712 payload and the two Farcaster contracts, shared by page and tests |
| `web/` | The page: signing, relaying and checking |
| `miniapp.json`, `scripts/site.mjs` | Mini app settings and the site build |
| `scripts/deploy.mjs` | Deployment |
| `test/` | Contract tests, manifest tests, browser tests, live-fork test |

## Known limits

- **The signer must be the wallet that holds the access NFT** (the Farcaster
  in-app wallet). The page shows which wallet that is for any Farcaster ID.
- **The mini app has not run inside the real Farcaster app yet**, only inside a
  stand-in client that speaks the same protocol. The client's operator also
  decides which mini apps it shows.
- **VOTE2 is upgradeable**, so its operator can change how it behaves.
- **An Undo is not the legal opt-out.** The Terms of Use have their own
  thirty-day arbitration opt-out by email. See [docs/TERMS.md](docs/TERMS.md)
  for what the two contracts say.
- **The first contract's original October text was not read**; its IPFS file
  sat behind a browser check.
- **Not audited.**

## License

Apache-2.0
