import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";

const source = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function folder() {
  const root = mkdtempSync(join(tmpdir(), "hala-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    chmodSync(join(root, path), 0o755);
  };
  return { root, write };
}

const program = (name: string) => `#!/bin/sh\necho "${name} $*"\nexit 2\n`;

describe("`hala` of the npm package", () => {
  const platform = `${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;

  function install({ withPlatform = true } = {}) {
    const { root, write } = folder();
    const own = "node_modules/@halagames/library-cli/bin";
    write(`${own}/cli.mjs`, 'console.log("script", ...process.argv.slice(2));');
    copyFileSync(source("../npm/hala.mjs"), join(root, own, "hala.mjs"));
    if (withPlatform) write(`node_modules/@halagames/library-cli-${platform}/bin/hala`, program("binary"));
    return spawnSync("node", [join(root, own, "hala.mjs"), "auth", "header"], { encoding: "utf8" });
  }

  it("is the program of the platform, with its exit code", () => {
    expect(install()).toMatchObject({ stdout: "binary auth header\n", status: 2 });
  });

  it("is the script without that package", () => {
    expect(install({ withPlatform: false })).toMatchObject({ stdout: "script auth header\n", status: 0 });
  });
});

describe("`scripts/hala` of the base plugin", () => {
  function run(files: Record<string, string>) {
    const { root, write } = folder();
    write("plugin/scripts/hala.mjs", "");
    for (const [path, text] of Object.entries(files)) write(path, text);
    copyFileSync(source("../../../plugins/hala/scripts/hala"), join(root, "plugin/scripts/hala"));
    // `dirname` is all it needs from the system: no Node, no installed `hala`.
    const dirnamePath = execFileSync("/bin/sh", ["-c", "command -v dirname"], { encoding: "utf8" }).trim();
    write("bin/dirname", `#!/bin/sh\nexec ${dirnamePath} "$@"\n`);
    return spawnSync("/bin/sh", [join(root, "plugin/scripts/hala"), "status"], {
      encoding: "utf8",
      env: { HOME: join(root, "home"), PATH: join(root, "bin") },
    });
  }

  it.each([
    ["the installed CLI, without Node", { "bin/hala": program("installed") }, "installed status\n"],
    ["the CLI of install.sh when it is not on PATH", { "home/.local/bin/hala": program("local") }, "local status\n"],
  ])("runs %s", (_, files, stdout) => {
    expect(run(files)).toMatchObject({ stdout, status: 2 });
  });

  it("runs the script beside it with a Node that can", () => {
    const { stdout } = run({ "bin/node": '#!/bin/sh\n[ "$1" = -e ] || echo "node $*"\n' });
    expect(stdout).toMatch(/^node .*\/plugin\/scripts\/hala\.mjs status\n$/);
  });

  it("says how to install it when there is neither, or Node is too old", () => {
    for (const files of [{}, { "bin/node": "#!/bin/sh\nexit 1\n" }] as Record<string, string>[]) {
      const { stderr, status } = run(files);
      expect(status).toBe(127);
      expect(stderr).toContain("https://library.halagames.com/install.sh");
    }
  });
});
