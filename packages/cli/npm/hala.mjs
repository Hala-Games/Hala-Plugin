#!/usr/bin/env node
// The CLI of the npm package: the program for this platform, which npm installed
// beside it. Only that one reaches the Windows Credential Manager.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const { platform, arch, argv } = process;
const name = `${platform === "win32" ? "windows" : platform}-${arch}`;
let program;
try {
  program = createRequire(import.meta.url).resolve(
    `@halagames/library-cli-${name}/bin/hala${platform === "win32" ? ".exe" : ""}`,
  );
} catch {
  // Another platform, or npm was told to leave out optional packages. On Windows the
  // script then says how to install the program, and does nothing else.
}
const result = program && spawnSync(program, argv.slice(2), { stdio: "inherit" });
if (result && !result.error) process.exitCode = result.status ?? 1;
else await import("./cli.mjs");
