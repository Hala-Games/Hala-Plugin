import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };

const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

describe("hala --version", () => {
  it("prints the package version", () => {
    // Run the bin file itself (shebang + executable bit), as `hala` would be invoked.
    const out = execFileSync(cli, ["--version"], { encoding: "utf8" });
    expect(out.trim()).toBe(pkg.version);
  });
});
