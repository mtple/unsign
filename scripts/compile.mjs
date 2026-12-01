// Compiles contracts/ with solc-js and writes ABI + bytecode to artifacts/.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const solc = require("solc");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".sol") ? [p] : [];
  });
}

export function compile() {
  const sources = {};
  for (const file of walk(join(root, "contracts"))) {
    sources[relative(root, file)] = { content: readFileSync(file, "utf8") };
  }
  const input = {
    language: "Solidity",
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const findImports = (path) => {
    for (const base of [root, join(root, "node_modules")]) {
      try {
        return { contents: readFileSync(join(base, path), "utf8") };
      } catch {}
    }
    return { error: `not found: ${path}` };
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
  const errors = (out.errors ?? []).filter((e) => e.severity === "error");
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join("\n"));
  for (const w of out.errors ?? []) console.warn(w.formattedMessage);

  const artifacts = {};
  for (const [file, contracts] of Object.entries(out.contracts)) {
    if (!file.startsWith("contracts/")) continue;
    for (const [name, c] of Object.entries(contracts)) {
      artifacts[name] = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
    }
  }
  mkdirSync(join(root, "artifacts"), { recursive: true });
  for (const [name, a] of Object.entries(artifacts)) {
    writeFileSync(join(root, "artifacts", `${name}.json`), JSON.stringify(a, null, 2));
  }
  return artifacts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = compile();
  for (const [name, { bytecode }] of Object.entries(a)) {
    console.log(`${name}: ${(bytecode.length - 2) / 2} bytes`);
  }
}
