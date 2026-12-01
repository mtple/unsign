// A stand-in Farcaster client: hosts the page in an iframe and speaks the real
// mini app protocol to it using Farcaster's own host package.
import { exposeToIframe } from "@farcaster/miniapp-host";

const { appUrl, rpcUrl, account, fid } = window.HARNESS;
const iframe = document.getElementById("app");
let id = 0;
window.hostCalls = { ready: 0, methods: [] };

const ethProvider = {
  request: async ({ method, params }) => {
    window.hostCalls.methods.push(method);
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
  on() {},
  removeListener() {},
};

exposeToIframe({
  iframe,
  miniAppOrigin: new URL(appUrl).origin,
  ethProvider,
  sdk: {
    context: { user: { fid }, client: { clientFid: 9152, added: false }, location: { type: "launcher" } },
    ready: () => { window.hostCalls.ready++; },
    getCapabilities: async () => ["actions.ready", "wallet.getEthereumProvider"],
    getChains: async () => ["eip155:8453"],
    close() {}, openUrl() {}, eip6963RequestProvider() {}, setPrimaryButton() {},
    impactOccurred() {}, notificationOccurred() {}, selectionChanged() {}, updateBackState() {},
  },
});
iframe.src = appUrl;
