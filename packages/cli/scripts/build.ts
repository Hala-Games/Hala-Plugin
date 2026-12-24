// Builds everything a release needs into `dist/`: bun scripts/build.ts <version>
//
//   hala-<platform>[.exe]   the CLI, one file for each platform
//   npm/*.tgz               one package for each platform, which install.sh downloads, and
//                           `@halagames/library-cli`, which npm installs together with it
//   install.sh              for https://library.halagames.com/install.sh
//   plugin/, hala.zip       the base plugin
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { type ZipEntry, zip } from "../src/zip.ts";

const PLATFORMS = [
  { name: "darwin-arm64", os: "darwin", cpu: "arm64" },
  { name: "darwin-x64", os: "darwin", cpu: "x64" },
  { name: "linux-x64", os: "linux", cpu: "x64" },
  { name: "windows-x64", os: "win32", cpu: "x64" },
];

const root = fileURLToPath(new URL("../../../", import.meta.url));
const cli = join(root, "packages/cli/src/cli.ts");
const dist = join(root, "dist");
const [version = ""] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$/.test(version)) throw new Error("usage: bun scripts/build.ts <version>");

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const run = promisify(execFile);
const build = (...args: string[]) =>
  run("bun", ["build", cli, "--minify", `--define=HALA_VERSION="${version}"`, ...args], { cwd: dist });

/** Returns the path of the tarball. */
async function pack(name: string, fields: object, files: [from: string, to: string][]): Promise<string> {
  const folder = join(dist, "npm", name);
  mkdirSync(join(folder, "bin"), { recursive: true });
  for (const [from, to] of files) copyFileSync(from, join(folder, to));
  const manifest = { name: `@halagames/${name}`, version, description: "CLI of the Hala Library", license: "UNLICENSED" };
  writeFileSync(join(folder, "package.json"), JSON.stringify({ ...manifest, ...fields }, null, 2));
  await run("npm", ["pack", "--silent", "--pack-destination", join(dist, "npm")], { cwd: folder });
  rmSync(folder, { recursive: true });
  return join(dist, "npm", `halagames-${name}-${version}.tgz`);
}

function listFiles(folder: string): ZipEntry[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => ({
      path: relative(folder, path).replaceAll("\\", "/"),
      bytes: readFileSync(path),
      executable: (statSync(path).mode & 0o111) !== 0,
    }));
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist);

const script = join(dist, "hala.mjs");
await build("--target=node", "--format=esm", `--outfile=${script}`);
writeFileSync(script, readFileSync(script, "utf8").replace(/^#!.*\n/, "#!/usr/bin/env node\n"));
chmodSync(script, 0o755);
const platformPackages = PLATFORMS.map(({ name }) => [`@halagames/library-cli-${name}`, version]);
await pack(
  "library-cli",
  { bin: { hala: "bin/hala.mjs" }, engines: { node: ">=22" }, optionalDependencies: Object.fromEntries(platformPackages) },
  [
    [join(root, "packages/cli/npm/hala.mjs"), "bin/hala.mjs"],
    [script, "bin/cli.mjs"],
  ],
);

const checksums = await Promise.all(
  PLATFORMS.map(async ({ name, os, cpu }) => {
    const extension = os === "win32" ? ".exe" : "";
    const binary = join(dist, `hala-${name}${extension}`);
    // Claude Code runs `hala` in the folder of any project: that folder must not configure it.
    const isolated = ["--no-compile-autoload-dotenv", "--no-compile-autoload-bunfig"];
    await build("--compile", ...isolated, `--target=bun-${name}`, `--outfile=${binary}`);
    const tarball = await pack(`library-cli-${name}`, { os: [os], cpu: [cpu] }, [[binary, `bin/hala${extension}`]]);
    return { name, sum: sha256(readFileSync(tarball)) };
  }),
);
// `bun build --compile` leaves a copy of itself in the folder it ran in.
for (const name of readdirSync(dist)) if (name.endsWith(".bun-build")) rmSync(join(dist, name));
let install = readFileSync(join(root, "packages/cli/install.sh"), "utf8").replace("@VERSION@", version);
for (const { name, sum } of checksums) install = install.replace(`@SHA256_${name}@`, sum);
writeFileSync(join(dist, "install.sh"), install, { mode: 0o755 });

const plugin = join(dist, "plugin");
cpSync(join(root, "plugins/hala"), plugin, { recursive: true });
// For a machine without the CLI. Not the four binaries: they are 190 MB zipped, and
// the Library takes 50.
copyFileSync(script, join(plugin, "scripts/hala.mjs"));
rmSync(script);
for (const manifest of [".claude-plugin/plugin.json", ".codex-plugin/plugin.json"]) {
  const path = join(plugin, manifest);
  writeFileSync(path, `${JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")), version }, null, 2)}\n`);
}
writeFileSync(join(dist, "hala.zip"), await zip(listFiles(plugin)));
