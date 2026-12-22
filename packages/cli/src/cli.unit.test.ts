import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

describe("hala --version", () => {
  it("prints the package version", () => {
    const out = execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" });
    expect(out.trim()).toBe(pkg.version);
  });
});
