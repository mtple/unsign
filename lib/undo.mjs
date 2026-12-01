// Shared by the tests, the scripts and the web page: how an Undo is built.

export const STATEMENT =
  "I accepted this social contract only because it was required to keep using the app. " +
  "This is my public, signed notice that I do not endorse it and do not stand behind that acceptance.";

/**
 * The Network School Farcaster client's two social contracts, as read from Base on 1 Dec 2026.
 * Both are non-transferable NFTs numbered by Farcaster id, held by the wallet that signed.
 */
export const FARCASTER_CONTRACTS = [
  {
    name: "Network School Farcaster vote (VOTE, Oct 2026)",
    chainId: 8453,
    accessNft: "0x4ecfEd276c566AeB49Da1f3A888E8Dbb7263028D",
    tokenIdLabel: "Your Farcaster ID (fid)",
  },
  {
    name: "Network Code (VOTE2, Nov 2026)",
    chainId: 8453,
    accessNft: "0x7c94BAD60B8758A367EF615E141d497346e8c344",
    tokenIdLabel: "Your Farcaster ID (fid)",
  },
];

export const UNDO_TYPES = {
  Undo: [
    { name: "accessNft", type: "address" },
    { name: "tokenId", type: "uint256" },
    { name: "statement", type: "string" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
};

export function undoDomain(chainId, registry) {
  return { name: "Undo Social Contract", version: "1", chainId, verifyingContract: registry };
}

/** The full EIP-712 payload the access NFT's holder signs for `undoFor`. */
export function undoTypedData({ chainId, registry, accessNft, tokenId, nonce, deadline }) {
  return {
    domain: undoDomain(chainId, registry),
    types: UNDO_TYPES,
    primaryType: "Undo",
    message: { accessNft, tokenId: BigInt(tokenId), statement: STATEMENT, nonce: BigInt(nonce), deadline: BigInt(deadline) },
  };
}

export const ACCESS_NFT_ABI = [
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "address" }] },
];
