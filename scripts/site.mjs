// Assembles the hostable site in dist/: the page, its script, images, and the
// mini app pieces (embed tag + /.well-known/farcaster.json) built from miniapp.json.
//   npm run build && node scripts/site.mjs        (SITE_URL=https://... overrides miniapp.json)
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The embed tag content and the manifest for a given site URL. Exported for tests. */
export function miniAppFiles(cfg, siteUrl) {
  const url = (p = "") => `${siteUrl.replace(/\/+$/, "")}/${p}`;
  const embed = {
    version: "1",
    imageUrl: url("embed.png"),
    button: {
      title: cfg.buttonTitle,
      action: { type: "launch_miniapp", name: cfg.name, url: url(), splashImageUrl: url("splash.png"), splashBackgroundColor: cfg.backgroundColor },
    },
  };
  const manifest = {
    accountAssociation: cfg.accountAssociation,
    miniapp: {
      version: "1",
      name: cfg.name,
      homeUrl: url(),
      iconUrl: url("icon.png"),
      splashImageUrl: url("splash.png"),
      splashBackgroundColor: cfg.backgroundColor,
      subtitle: cfg.subtitle,
      description: cfg.description,
      primaryCategory: cfg.primaryCategory,
      tags: cfg.tags,
      ogTitle: cfg.name,
      ogDescription: cfg.subtitle,
      requiredChains: ["eip155:8453"],
      requiredCapabilities: ["wallet.getEthereumProvider"],
    },
  };
  return { embed, manifest };
}

export function buildSite({ siteUrl, out = join(root, "dist") } = {}) {
  const cfg = JSON.parse(readFileSync(join(root, "miniapp.json"), "utf8"));
  siteUrl = siteUrl ?? process.env.SITE_URL ?? cfg.siteUrl;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, ".well-known"), { recursive: true });
  for (const f of ["app.js", "config.js", "icon.png", "splash.png", "embed.png"]) copyFileSync(join(root, "web", f), join(out, f));
  let html = readFileSync(join(root, "web/index.html"), "utf8");
  const notes = [];
  if (siteUrl) {
    const { embed, manifest } = miniAppFiles(cfg, siteUrl);
    const content = JSON.stringify(embed).replace(/&/g, "&amp;").replace(/'/g, "&#39;");
    html = html.replace("<!--MINIAPP_EMBED-->", `<meta name="fc:miniapp" content='${content}'>\n<meta property="og:title" content="${cfg.name}">\n<meta property="og:image" content="${embed.imageUrl}">`);
    writeFileSync(join(out, ".well-known/farcaster.json"), JSON.stringify(manifest, null, 2) + "\n");
    if (!cfg.accountAssociation.signature) notes.push("accountAssociation in miniapp.json is empty: Farcaster clients will not list the app until it is signed for this domain.");
  } else {
    html = html.replace("<!--MINIAPP_EMBED-->", "");
    notes.push("No site URL (set siteUrl in miniapp.json or SITE_URL): built a plain web page with no mini app embed or manifest.");
  }
  writeFileSync(join(out, "index.html"), html);
  return { out, siteUrl, notes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = buildSite();
  console.log(`site written to ${r.out}${r.siteUrl ? ` for ${r.siteUrl}` : ""}`);
  for (const n of r.notes) console.log(`note: ${n}`);
}
