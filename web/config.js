// Everything the page needs to know lives here. Edit after deploying.
window.UNDO_CONFIG = {
  // Base: the chain both Network School Farcaster contracts live on.
  chainId: 8453,
  chainName: "Base",
  rpcUrl: "https://mainnet.base.org",
  explorer: "https://basescan.org",

  // Set to the address printed by `npm run deploy`.
  undoRegistry: null,

  // The social contracts people can undo: each is an access NFT on this chain
  // that proves acceptance. A new one is one more entry here, no redeploy.
  contracts: [
    {
      name: "Network School Farcaster vote (VOTE, Oct 2026)",
      accessNft: "0x4ecfEd276c566AeB49Da1f3A888E8Dbb7263028D",
      tokenIdLabel: "Your Farcaster ID (fid)",
    },
    {
      name: "Network Code (VOTE2, Nov 2026)",
      accessNft: "0x7c94BAD60B8758A367EF615E141d497346e8c344",
      tokenIdLabel: "Your Farcaster ID (fid)",
    },
  ],
};
