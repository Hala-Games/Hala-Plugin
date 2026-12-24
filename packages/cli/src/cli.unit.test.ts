import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import pkg from "../package.json" with { type: "json" };

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

describe("hala --version", () => {
  it("prints the package version", () => {
    // Run the bin file itself (shebang + executable bit), as `hala` would be invoked.
    const out = execFileSync(cli, ["--version"], { encoding: "utf8" });
    expect(out.trim()).toBe(pkg.version);
  });
});

describe("hala auth header", () => {
  it("ends within 2 seconds although the keychain hangs", () => {
    const home = mkdtempSync(join(tmpdir(), "hala-"));
    onTestFinished(() => rmSync(home, { recursive: true, force: true }));
    for (const name of ["security", "secret-tool"]) {
      writeFileSync(join(home, name), "#!/bin/sh\nexec sleep 4\n", { mode: 0o755 });
    }
    const env = { ...process.env, HOME: home, PATH: `${home}:${process.env.PATH}`, LANG: "en_US.UTF-8" };
    const startedAt = performance.now();
    const { status, stdout, stderr } = spawnSync(cli, ["auth", "header"], { encoding: "utf8", env });
    expect(performance.now() - startedAt).toBeLessThan(2000);
    expect({ status, stdout }).toEqual({ status: 1, stdout: "" });
    expect(stderr).toContain("not ready in time");
  });
});
