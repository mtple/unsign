// Starts a local test chain using the anvil binary from the @foundry-rs/anvil npm package.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const bin = createRequire(import.meta.url).resolve("@foundry-rs/anvil/bin.mjs");

/** Spawns anvil; call .kill() on the result to stop it. */
export function spawnAnvil(args = []) {
  return spawn(process.execPath, [bin, ...args, "--silent"], { stdio: "ignore", env: { ...process.env, TARGET_TOOL: "anvil" } });
}
