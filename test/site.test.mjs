// The mini app manifest and embed tag must pass Farcaster's own validators.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { domainManifestSchema, safeParseMiniAppEmbed } from "@farcaster/miniapp-core";
import { miniAppFiles, buildSite } from "../scripts/site.mjs";

const cfg = JSON.parse(readFileSync(new URL("../miniapp.json", import.meta.url), "utf8"));
const signed = { ...cfg, accountAssociation: { header: "eyJmaWQiOjF9", payload: "eyJkb21haW4iOiJ1bnNpZ24uZXhhbXBsZSJ9", signature: "MHhhYmNk" } };

test("the manifest passes the SDK's manifest schema", () => {
  const { manifest } = miniAppFiles(signed, "https://unsign.example");
  const r = domainManifestSchema.safeParse(manifest);
  assert.equal(r.success, true, JSON.stringify(r.error?.issues));
  assert.equal(manifest.miniapp.homeUrl, "https://unsign.example/");
  assert.deepEqual(manifest.miniapp.requiredChains, ["eip155:8453"]);
});

test("the embed tag passes the SDK's embed schema", () => {
  const { embed } = miniAppFiles(signed, "https://unsign.example/");
  const r = safeParseMiniAppEmbed(embed);
  assert.equal(r.success, true, JSON.stringify(r.error?.issues));
  assert.equal(embed.button.action.type, "launch_miniapp");
});

test("images have the sizes the spec requires, with no alpha channel", () => {
  for (const [file, w, h] of [["icon.png", 1024, 1024], ["splash.png", 200, 200], ["embed.png", 1200, 800]]) {
    const b = readFileSync(new URL(`../web/${file}`, import.meta.url));
    assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [w, h], file);
    assert.equal(b[25], 2, `${file} must be RGB without alpha`);
  }
});

test("the site build writes the manifest and embed only when a site URL is set", { skip: !existsSync(new URL("../web/app.js", import.meta.url)) && "run npm run build first" }, () => {
  const withUrl = buildSite({ siteUrl: "https://unsign.example", out: mkdtempSync(join(tmpdir(), "unsign-")) });
  const html = readFileSync(join(withUrl.out, "index.html"), "utf8");
  const content = html.match(/<meta name="fc:miniapp" content='([^']+)'>/)[1].replace(/&amp;/g, "&");
  assert.equal(safeParseMiniAppEmbed(JSON.parse(content)).success, true);
  assert.equal(JSON.parse(readFileSync(join(withUrl.out, ".well-known/farcaster.json"), "utf8")).miniapp.name, "Undo");

  const plain = buildSite({ siteUrl: "", out: mkdtempSync(join(tmpdir(), "unsign-")) });
  assert.equal(readFileSync(join(plain.out, "index.html"), "utf8").includes("fc:miniapp"), false);
  assert.equal(existsSync(join(plain.out, ".well-known/farcaster.json")), false);
});
