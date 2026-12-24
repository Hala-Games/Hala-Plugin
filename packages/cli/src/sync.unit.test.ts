import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { buffer } from "node:stream/consumers";
import { describe, expect, it, vi } from "vitest";
import { ZipFile } from "yazl";

import { LIBRARY, logIn, type Machine, machine, windowsCredentials } from "./context.fixture.ts";
import { zip } from "./zip.ts";

// The real ones, until a test says otherwise.
vi.mock("node:fs/promises", { spy: true });

type Plugin = { name: string; version: string; bytes: Buffer; sha256?: string };

const plugin = async (name: string, version: string, text = version): Promise<Plugin> => ({
  name,
  version,
  bytes: await zip([
    { path: ".codex-plugin/plugin.json", bytes: Buffer.from(JSON.stringify({ name, version })), executable: false },
    { path: "skills/demo/run.sh", bytes: Buffer.from(text), executable: true },
  ]),
});

/** What the Library sends from now on. */
function serve(m: Machine, plugins: Plugin[]) {
  m.routes[`GET ${LIBRARY}/codex/catalog.json`] = () =>
    Response.json({
      plugins: plugins.map(({ name, version, bytes, sha256 }) => ({
        name,
        version,
        url: `${LIBRARY}/plugins/${name}/${version}.zip`,
        sha256: sha256 ?? createHash("sha256").update(bytes).digest("hex"),
      })),
    });
  for (const { name, version, bytes } of plugins) {
    m.routes[`GET ${LIBRARY}/plugins/${name}/${version}.zip`] = () => new Response(new Uint8Array(bytes));
  }
}

const marketplacePath = (m: Machine) => join(m.home, ".agents", "plugins", "marketplace.json");
const marketplace = (m: Machine) => JSON.parse(readFileSync(marketplacePath(m), "utf8"));
const names = (m: Machine) => marketplace(m).plugins.map(({ name }: { name: string }) => name);
const folder = (m: Machine, ...path: string[]) => join(m.home, ".hala", "plugins", ...path);
const changes = (m: Machine) => m.ran.filter((line) => /plugin (add|remove)/.test(line));

/** Like Codex 0.180: `list` leaves out what is no longer in the marketplace. */
function installCodex(m: Machine) {
  const installed = new Map<string, string>();
  const failing = new Set<string>();
  m.commands.codex = ([, action, id = ""]) => {
    const [name = ""] = id.split("@");
    if (failing.has(`${action} ${name}`)) return { code: 1 };
    if (action === "list") {
      const listed = [...installed].filter(([key]) => names(m).includes(key));
      const plugins = listed.map(([key, version]) => ({ name: key, marketplaceName: marketplace(m).name, version }));
      return { stdout: JSON.stringify({ installed: plugins, available: [] }) };
    }
    if (action === "remove") installed.delete(name);
    if (action === "add") {
      const { source } = marketplace(m).plugins.find((entry: { name: string }) => entry.name === name);
      installed.set(name, JSON.parse(readFileSync(join(m.home, source.path, ".codex-plugin/plugin.json"), "utf8")).version);
    }
    return {};
  };
  return { installed, failing };
}

async function codexMachine() {
  const m = machine();
  await logIn(m.ctx);
  return { m, ...installCodex(m) };
}

describe("hala sync for Codex", () => {
  it("installs the plugins of the catalog", async () => {
    const { m, installed } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0"), await plugin("hala-dev", "1.7.0")]);
    expect(await m.hala("sync")).toBe(0);
    expect(marketplace(m)).toMatchObject({
      name: "hala",
      plugins: [
        { name: "hala", source: { source: "local", path: "./.hala/plugins/hala/0.2.0" } },
        { name: "hala-dev", source: { source: "local", path: "./.hala/plugins/hala-dev/1.7.0" } },
      ],
    });
    expect(changes(m)).toEqual(["codex plugin add hala@hala", "codex plugin add hala-dev@hala"]);
    expect(Object.fromEntries(installed)).toEqual({ hala: "0.2.0", "hala-dev": "1.7.0" });
    expect(statSync(folder(m, "hala/0.2.0/skills/demo/run.sh")).mode & 0o111).not.toBe(0);
    expect(m.requests.every(({ authorization }) => authorization === "Bearer access-1")).toBe(true);
  });

  it("does nothing the second time", async () => {
    const { m } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0")]);
    await m.hala("sync");
    const before = { changes: changes(m).length, requests: m.requests.length };
    expect(await m.hala("sync")).toBe(0);
    expect(changes(m)).toHaveLength(before.changes);
    expect(m.requests).toHaveLength(before.requests + 1);
  });

  it("AC-12.1: takes away the skills of a clearance the user lost", async () => {
    const { m, installed } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0"), await plugin("hala-dev", "1.9.0", "level 2"), await plugin("hala-hr", "1.3.0")]);
    await m.hala("sync");
    // Down to clearance 1: a smaller variant of one space, nothing of the other.
    serve(m, [await plugin("hala", "0.2.0"), await plugin("hala-dev", "1.4.0", "level 1")]);
    expect(await m.hala("sync")).toBe(0);
    expect(names(m)).toEqual(["hala", "hala-dev"]);
    expect(existsSync(folder(m, "hala-hr"))).toBe(false);
    expect(existsSync(folder(m, "hala-dev/1.9.0"))).toBe(false);
    expect(readFileSync(folder(m, "hala-dev/1.4.0/skills/demo/run.sh"), "utf8")).toBe("level 1");
    expect(Object.fromEntries(installed)).toEqual({ hala: "0.2.0", "hala-dev": "1.4.0" });
  });

  it("removes everything on an empty catalog (D-LIB-21)", async () => {
    const { m, installed } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0")]);
    await m.hala("sync");
    serve(m, []);
    expect(await m.hala("sync")).toBe(0);
    expect(names(m)).toEqual([]);
    expect(existsSync(folder(m, "hala"))).toBe(false);
    expect(installed.size).toBe(0);
  });

  it("tries a remove that failed again on the next sync", async () => {
    const { m, installed, failing } = await codexMachine();
    serve(m, [await plugin("hala-dev", "1.7.0")]);
    await m.hala("sync");
    serve(m, []);
    failing.add("remove hala-dev");
    expect(await m.hala("sync")).toBe(1);
    expect(installed.has("hala-dev")).toBe(true);
    failing.clear();
    expect(await m.hala("sync")).toBe(0);
    expect(installed.has("hala-dev")).toBe(false);
  });

  it("keeps the old files when new ones of the same version cannot be put in place", async () => {
    const { m } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0", "old")]);
    await m.hala("sync");
    serve(m, [await plugin("hala", "0.2.0", "new")]);
    const script = folder(m, "hala/0.2.0/skills/demo/run.sh");
    const { rename: actual } = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    let failed = false;
    vi.mocked(rename).mockImplementation(async (from, to) => {
      if (!failed && to === folder(m, "hala/0.2.0")) {
        failed = true;
        throw new Error("EIO");
      }
      return actual(from, to);
    });
    expect(await m.hala("sync")).toBe(1);
    expect(failed).toBe(true);
    expect(readFileSync(script, "utf8")).toBe("old");
    vi.mocked(rename).mockImplementation(actual);
    expect(await m.hala("sync")).toBe(0);
    expect(readFileSync(script, "utf8")).toBe("new");
  });

  it("keeps the old version when the sha256 is wrong, and updates the others (E-12.2)", async () => {
    const { m, installed } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0"), await plugin("hala-dev", "1.7.0")]);
    await m.hala("sync");
    serve(m, [await plugin("hala", "0.3.0"), { ...(await plugin("hala-dev", "1.8.0")), sha256: "0".repeat(64) }]);
    expect(await m.hala("sync")).toBe(1);
    expect(m.err.join()).toContain("hala-dev 1.8.0: sha256 does not match");
    expect(Object.fromEntries(installed)).toEqual({ hala: "0.3.0", "hala-dev": "1.7.0" });
    expect(existsSync(folder(m, "hala-dev/1.7.0"))).toBe(true);
    expect(existsSync(folder(m, "hala-dev/1.8.0"))).toBe(false);
  });

  it.each([
    ["a 401", () => new Response(null, { status: 401 }), 2],
    ["a 500", () => new Response(null, { status: 500 }), 1],
    ["something that is not a catalog", () => new Response("<html>"), 1],
  ])("changes nothing on %s", async (_, answer, exitCode) => {
    const { m, installed } = await codexMachine();
    serve(m, [await plugin("hala", "0.2.0")]);
    await m.hala("sync");
    m.routes[`GET ${LIBRARY}/codex/catalog.json`] = answer;
    expect(await m.hala("sync")).toBe(exitCode);
    expect(names(m)).toEqual(["hala"]);
    expect(installed.get("hala")).toBe("0.2.0");
  });

  it.each([
    ["a name that is a path", { name: "../../x" }],
    ["a name of somebody else", { name: "other" }],
    ["a version that is a path", { version: "../1" }],
    ["a zip on another host", { url: "https://library.halagames.com.example.com/plugins/a.zip" }],
  ])("refuses a catalog with %s", async (_, wrong) => {
    const { m } = await codexMachine();
    const entry = { name: "hala", version: "0.2.0", url: `${LIBRARY}/plugins/hala/0.2.0.zip`, sha256: "0".repeat(64) };
    m.routes[`GET ${LIBRARY}/codex/catalog.json`] = () => Response.json({ plugins: [{ ...entry, ...wrong }] });
    expect(await m.hala("sync")).toBe(1);
    expect(m.requests).toHaveLength(1);
    expect(existsSync(marketplacePath(m))).toBe(false);
  });

  it("refuses an archive with a symbolic link", async () => {
    const { m } = await codexMachine();
    const archive = new ZipFile();
    archive.addBuffer(Buffer.from("/etc/passwd"), "skills/link", { mode: 0o120777 });
    archive.end();
    const bytes = await buffer(archive.outputStream);
    serve(m, [{ name: "hala-dev", version: "1.0.0", bytes }]);
    expect(await m.hala("sync")).toBe(1);
    expect(existsSync(folder(m, "hala-dev", "1.0.0"))).toBe(false);
    expect(names(m)).toEqual([]);
  });

  it("keeps the marketplace of the user, its name too", async () => {
    const { m } = await codexMachine();
    mkdirSync(join(m.home, ".agents", "plugins"), { recursive: true });
    const own = { name: "mine", source: { source: "local", path: "./code/mine" } };
    writeFileSync(marketplacePath(m), JSON.stringify({ name: "personal", interface: { displayName: "Me" }, plugins: [own] }));
    serve(m, [await plugin("hala", "0.2.0")]);
    expect(await m.hala("sync")).toBe(0);
    expect(marketplace(m)).toMatchObject({ name: "personal", interface: { displayName: "Me" }, plugins: [own, { name: "hala" }] });
    expect(changes(m)).toEqual(["codex plugin add hala@personal"]);
  });

  it("does not touch a marketplace that is not JSON", async () => {
    const { m } = await codexMachine();
    mkdirSync(join(m.home, ".agents", "plugins"), { recursive: true });
    writeFileSync(marketplacePath(m), "{ broken");
    expect(await m.hala("sync")).toBe(1);
    expect(readFileSync(marketplacePath(m), "utf8")).toBe("{ broken");
    expect(m.requests).toEqual([]);
  });
});

describe("hala setup codex", () => {
  it("syncs, then runs every hour with launchd", async () => {
    const m = machine({ platform: "darwin", env: { PATH: "/a&b:/usr/bin" } });
    await logIn(m.ctx);
    installCodex(m);
    m.commands.launchctl = ([action]) => ({ code: action === "bootout" ? 3 : 0 });
    serve(m, [await plugin("hala", "0.2.0")]);
    expect(await m.hala("setup", "codex")).toBe(0);
    const plist = readFileSync(join(m.home, "Library/LaunchAgents/com.halagames.hala.sync.plist"), "utf8");
    expect(plist).toContain("<string>/opt/hala</string><string>sync</string>");
    expect(plist).toContain("<integer>3600</integer>");
    expect(plist).toContain("/a&amp;b:/usr/bin");
    expect(m.ran.at(-1)).toMatch(/^launchctl bootstrap gui\/\d+ /);
  });

  it("uses a systemd user timer on Linux", async () => {
    const { m } = await codexMachine();
    m.commands.systemctl = () => ({});
    serve(m, []);
    expect(await m.hala("setup", "codex")).toBe(0);
    const unit = (name: string) => readFileSync(join(m.home, ".config/systemd/user", name), "utf8");
    expect(unit("hala-sync.service")).toContain('ExecStart="/opt/hala" "sync"');
    expect(unit("hala-sync.timer")).toContain("OnUnitActiveSec=1h");
    expect(m.ran.at(-1)).toBe("systemctl --user enable --now hala-sync.timer");
  });

  it("uses the Task Scheduler on Windows", async () => {
    const { m } = await codexMachine();
    m.ctx.platform = "win32";
    await windowsCredentials(m);
    m.commands.schtasks = () => ({});
    serve(m, []);
    expect(await m.hala("setup", "codex")).toBe(0);
    expect(m.ran.at(-1)).toBe('schtasks /Create /F /SC HOURLY /TN Hala Library sync /TR "/opt/hala" sync');
  });

  it("schedules nothing without a login", async () => {
    const m = machine();
    installCodex(m);
    expect(await m.hala("setup", "codex")).toBe(2);
    expect(m.ran.join()).not.toContain("systemctl");
  });
});

describe("hala setup claude (AC-11.1)", () => {
  const settingsPath = (m: Machine) => join(m.home, ".claude", "settings.json");
  const settings = (m: Machine) => JSON.parse(readFileSync(settingsPath(m), "utf8"));

  it("adds the marketplace and keeps every other key", async () => {
    const m = machine();
    mkdirSync(join(m.home, ".claude"));
    const other = { source: { source: "github", repo: "a/b" } };
    writeFileSync(settingsPath(m), JSON.stringify({ model: "opus", extraKnownMarketplaces: { other } }));
    m.commands.hala = () => ({});
    expect(await m.hala("setup", "claude")).toBe(0);
    expect(settings(m)).toEqual({
      model: "opus",
      extraKnownMarketplaces: {
        other,
        hala: {
          source: { source: "url", url: `${LIBRARY}/claude/marketplace.json`, headersHelper: "hala auth header" },
          autoUpdate: true,
        },
      },
    });
    expect(m.out.join()).toContain("Open a new Claude Code session");
    expect(m.err).toEqual([]);
  });

  it("creates the settings, and warns when `hala` is not on PATH", async () => {
    const m = machine();
    expect(await m.hala("setup", "claude")).toBe(0);
    expect(settings(m).extraKnownMarketplaces.hala.autoUpdate).toBe(true);
    expect(m.err.join()).toContain("PATH");
  });

  it("does not touch settings that are not JSON", async () => {
    const m = machine();
    mkdirSync(join(m.home, ".claude"));
    writeFileSync(settingsPath(m), "{ // comment\n}");
    expect(await m.hala("setup", "claude")).toBe(1);
    expect(readFileSync(settingsPath(m), "utf8")).toBe("{ // comment\n}");
  });

  it("makes `hala sync` update the marketplace, without Codex", async () => {
    const m = machine();
    m.commands.claude = () => ({});
    await m.hala("setup", "claude");
    expect(await m.hala("sync")).toBe(0);
    expect(m.ran).toContain("claude plugin marketplace update hala");
    expect(existsSync(marketplacePath(m))).toBe(false);
  });

  it("is what `hala sync` asks for on a machine with nothing", async () => {
    const m = machine();
    expect(await m.hala("sync")).toBe(1);
    expect(m.err.join()).toContain("hala setup claude");
  });
});
