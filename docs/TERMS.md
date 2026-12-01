# What the two contracts say

Read on 1 Dec 2026 from the Farcaster app's public content endpoint
(`client.farcaster.xyz/v2/network-code/content`). The full texts are not copied
here; the links below are where the app shows them. This is a reading aid, not
legal advice.

## Where the texts live

| Document | In the app | Content key | Version read |
| --- | --- | --- | --- |
| Vote page for the second contract ("Farcaster Frontier") | `farcaster.xyz/~/vote` | `network-school.vote.html` | 1081 |
| Terms of Use (last updated 30 Nov 2026) | `farcaster.xyz/~/terms` | `legal.terms-of-use.html` | 1090 |
| Privacy Policy | `farcaster.xyz/~/privacy` | `legal.privacy-policy.html` | 1057 |
| The Social Smart Contract and the Network Code | `farcaster.xyz/~/code` | `network-school.code.html` | 829 |
| The three strings a VOTE2 signature commits to | shown on the vote sheet | `network-school.agreement.strings` | 1091 |

## What a VOTE2 signature commits to, exactly

The `contentHash` in every VOTE2 vote since 30 Nov 2026 is
`0x5d1e72bd6ef73b90f6c06442adc35e8e4c47ccdd36a23a3e77cdc6a708629f4f`.
That is the SHA-256 of these three strings, as sorted compact JSON. This was
recomputed from the downloaded strings and matches.

- `noticeBar.text`: "Join the Network School Farcaster client"
- `signature.stayDescription`: "I agree to the Terms of Use, Privacy Policy, Network Code and this vote."
- `voteBanner.alt`: "I voted for Network School · terms a0805b2871794a6a8298bcac14a40c60229d5b15ba903aa68b98d03246f09ced"

So the onchain hash covers one sentence of agreement plus a second hash that
stands for the terms. Which document or bundle `a0805b28…` is the hash of was
not established: it is not the plain SHA-256 of any single page above.

## The second contract: Farcaster Frontier

The vote page calls it "Social Smart Contract #2" and frames it as declaring
Farcaster "a real money testnet". Its key sentence:

> By signing this social smart contract, along with the full terms and the
> Network Code moderation guidelines, you recognize that Farcaster is a real
> money testnet and that you waive all claims, to the maximum extent permitted
> by applicable law.

It also announces that wallets holding over $100 become withdraw-only after
5 Dec 2026 and that old DMs not downloaded by then are taken offline. Not
signing leaves the account read-only in the app.

## The Terms of Use it pulls in

The operator is NS0 PTE LTD (Singapore), doing business as Network School.

- **Release of claims.** "You release, waive and forever discharge the released
  parties from all claims ... arising from or related to the services,
  including any security incident and any loss of digital assets or data."
- **Liability.** Capped at what you paid in the previous twelve months, with a
  fallback of one hundred US dollars if a court rejects a zero cap.
- **Arbitration.** Binding individual arbitration under Singapore's SIAC rules,
  no class actions, Singapore law.
- **Arbitration opt-out.** You may opt out by emailing `support@ns.com` within
  thirty days of first accepting a version of the Terms that includes the
  clause. The subject must read "Arbitration Opt-Out for @[your username]" and
  the email must state your username and that you opt out of arbitration.
- **Definition.** A "Social Smart Contract" is "each onchain vote or signature,
  offered in the App, by which you may accept (opt in to) or decline (opt out
  of) these Terms, the Network Code or other rules we present, together with
  any onchain token, such as an NFT, that records it."
- **Read-only.** Accounts that are moderated, or that do not accept the Network
  Code, "may be limited to read-only access."

## The first contract: the Network Code

The Network Code is a set of written rules "basically AI prompts" that an AI
model applies to every post and account in the app.

- **Rewards:** commendations for posts and accounts (teaching, building,
  helping, original insight, correcting the record, uplifting, civil
  disagreement).
- **Felonies, which typically mean a ban:** hate and denigration, threats and
  harm wishes, scams, a harassment pattern, spam or farming, constant
  undisclosed AI, pump shilling, being muted or blocked by many accounts, and
  "extremely negative off-platform behavior".
- **Misdemeanors, which typically mean a suspension:** starting a fight,
  stereotype jokes.
- **Infractions, which typically mean a warning:** rudeness, hoaxes or
  misinformation.
- **Appeals:** by form.

## Not found

- **The first contract's original October text.** Every VOTE vote names the
  IPFS file `bafkreidd42t6fegjniiheqj2omiucv222sjqhprokfiqdufd5xxmdcfxt4`. The
  public gateway tried put it behind a browser check, so it was not read. The
  app's old vote page now shows the Frontier text instead.
- **Earlier versions** of the Terms and of the VOTE2 strings (the hash was
  different on 29 Nov).

## What this means for an Undo

An Undo is a public statement of dissent. It is not the arbitration opt-out
above, and it does not withdraw the release of claims. The opt-out email is a
separate step with its own thirty-day clock, and the Terms describe it as the
way to opt out of arbitration.
