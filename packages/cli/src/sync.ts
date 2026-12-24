import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

import { authorized, serverError } from "./auth.ts";
import { hasClaudeMarketplace } from "./claude.ts";
import { CliError, type Context, LIBRARY_URL, NOT_FOUND } from "./context.ts";
import { halaDir, isObject, readJsonObject, withLock, writeFileAtomic } from "./files.ts";
import { unzip } from "./zip.ts";

type CatalogPlugin = { name: string; version: string; url: string; sha256: string };
type State = {
  /** What the folders under `~/.hala/plugins` hold. */
  plugins: Record<string, { version: string; sha256: string }>;
  /**
   * What Codex may have, with the marketplace it came from. `codex plugin list`
   * leaves out a plugin that is no longer in the marketplace, but Codex still uses it.
   */
  codex: Record<string, string>;
  lastSync: string | null;
  errors: string[];
};

const stateFile = (ctx: Context) => halaDir(ctx, "state.json");
const codexMarketplace = (ctx: Context) => join(ctx.home, ".agents", "plugins", "marketplace.json");
/** From the folder that holds `.agents`, as Codex reads it. */
const SOURCE_PREFIX = "./.hala/plugins/";

export async function readState(ctx: Context): Promise<State> {
  const state = (await readJsonObject(ctx, stateFile(ctx))) as Partial<State>;
  return { plugins: {}, codex: {}, lastSync: null, errors: [], ...state };
}

export const hasCodex = async (ctx: Context) => (await ctx.run("codex", ["--version"])).code !== NOT_FOUND;

export async function sync(ctx: Context): Promise<void> {
  await withLock(ctx, "sync", 15 * 60_000, async () => {
    const state = await readState(ctx);
    const codex = await hasCodex(ctx);
    const claude = await hasClaudeMarketplace(ctx);
    // Without Codex there can still be plugins to take away.
    const syncsCodex = codex || Object.keys(state.codex).length > 0 || Object.keys(state.plugins).length > 0;
    if (!syncsCodex && !claude) throw new CliError(ctx.t("syncNothing"));

    state.errors = [];
    if (syncsCodex) await syncCodex(ctx, state, codex);
    if (claude) {
      const { code } = await ctx.run("claude", ["plugin", "marketplace", "update", "hala"], { timeoutMs: 120_000 });
      if (code !== 0) state.errors.push(ctx.t("syncClaude"));
    }
    state.lastSync = new Date().toISOString();
    await writeState(ctx, state);
    if (state.errors.length > 0) throw new CliError(state.errors.join("\n"));
    ctx.out(ctx.t("syncDone"));
  });
}

const writeState = (ctx: Context, state: State) =>
  writeFileAtomic(stateFile(ctx), `${JSON.stringify(state, null, 2)}\n`, 0o600);

/** UC-12, the Codex flow, with the add and remove of D-LIB-21. */
async function syncCodex(ctx: Context, state: State, codex: boolean): Promise<void> {
  const marketplace = await readJsonObject(ctx, codexMarketplace(ctx));
  const catalog = await readCatalog(ctx);
  const wanted = new Set(catalog.map(({ name }) => name));

  const changed = new Set<string>();
  for (const plugin of catalog) {
    const current = state.plugins[plugin.name];
    const folder = halaDir(ctx, "plugins", plugin.name, plugin.version);
    // Different, not newer: a lower clearance can come with a lower version.
    const isCurrent = current?.version === plugin.version && current.sha256 === plugin.sha256;
    if (isCurrent && (await stat(folder).catch(() => null))) continue;
    const problem = await download(ctx, plugin, folder);
    if (problem) {
      state.errors.push(problem);
      continue;
    }
    state.plugins[plugin.name] = { version: plugin.version, sha256: plugin.sha256 };
    changed.add(plugin.name);
  }
  for (const name of Object.keys(state.plugins)) if (!wanted.has(name)) delete state.plugins[name];

  const marketplaceName = await writeMarketplace(ctx, marketplace, state.plugins);
  // Before Codex is told: if this stops half way, the next sync knows what is left.
  await writeState(ctx, state);

  if (codex) await updateCodex(ctx, state, marketplaceName, changed);
  else state.errors.push(ctx.t("syncCodexMissing"));
  await removeOldFolders(ctx, state);
}

/** Every field ends up in a path, a command line or a request with the token. */
async function readCatalog(ctx: Context): Promise<CatalogPlugin[]> {
  const url = `${LIBRARY_URL}/codex/catalog.json`;
  const response = await authorized(ctx, url);
  if (response.status !== 200) throw serverError(ctx, url, response.status);
  const body: unknown = await response.json().catch(() => null);
  const plugins = isObject(body) && Array.isArray(body.plugins) ? body.plugins : null;
  const isValid = (plugin: unknown): plugin is CatalogPlugin =>
    isObject(plugin) &&
    /^hala(-[a-z0-9-]{1,64})?$/.test(String(plugin.name)) &&
    /^\d+\.\d+\.\d+[0-9A-Za-z.+-]{0,90}$/.test(String(plugin.version)) &&
    /^[0-9a-f]{64}$/.test(String(plugin.sha256)) &&
    String(plugin.url).startsWith(`${LIBRARY_URL}/plugins/`);
  if (!plugins?.every(isValid)) throw new CliError(ctx.t("catalogInvalid"));
  return plugins;
}

/** Null when `folder` holds the plugin; otherwise what went wrong, with nothing changed. */
async function download(ctx: Context, plugin: CatalogPlugin, folder: string): Promise<string | null> {
  const { name, version, url, sha256 } = plugin;
  let bytes: Buffer;
  try {
    const response = await authorized(ctx, url);
    if (response.status !== 200) return ctx.t("syncDownload", { name, version, reason: `HTTP ${response.status}` });
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof CliError && error.exitCode === 2) throw error;
    return ctx.t("syncDownload", { name, version, reason: error instanceof Error ? error.message : "" });
  }
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) return ctx.t("syncSha", { name, version });

  const temporary = halaDir(ctx, "tmp", randomUUID());
  const previous = `${temporary}.old`;
  try {
    await mkdir(temporary, { recursive: true });
    await unzip(bytes, temporary);
    await mkdir(halaDir(ctx, "plugins", name), { recursive: true });
    // The same version can come with other bytes: the old ones stay until the new ones are in place.
    const replaces = Boolean(await stat(folder).catch(() => null));
    if (replaces) await rename(folder, previous);
    try {
      await rename(temporary, folder);
    } catch (error) {
      if (replaces) await rename(previous, folder);
      throw error;
    }
    await rm(previous, { recursive: true, force: true }).catch(() => {});
    return null;
  } catch {
    return ctx.t("syncArchive", { name, version });
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

/** Keeps what the user has in it: Codex reads one personal marketplace, whoever wrote it. */
async function writeMarketplace(
  ctx: Context,
  marketplace: Record<string, unknown>,
  plugins: State["plugins"],
): Promise<string> {
  const entries: unknown[] = Array.isArray(marketplace.plugins) ? marketplace.plugins : [];
  const others = entries.filter((entry) => {
    const source = isObject(entry) && isObject(entry.source) ? entry.source.path : undefined;
    return !(typeof source === "string" && source.startsWith(SOURCE_PREFIX));
  });
  const ours = Object.entries(plugins).map(([name, { version }]) => ({
    name,
    source: { source: "local", path: `${SOURCE_PREFIX}${name}/${version}` },
    policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
    category: "Productivity",
  }));
  const name = typeof marketplace.name === "string" ? marketplace.name : "hala";
  await writeFileAtomic(
    codexMarketplace(ctx),
    `${JSON.stringify({ ...marketplace, name, plugins: [...others, ...ours] }, null, 2)}\n`,
  );
  return name;
}

async function updateCodex(ctx: Context, state: State, marketplace: string, changed: Set<string>): Promise<void> {
  const codexPlugin = async (action: "add" | "remove", name: string, from: string) => {
    const { code } = await ctx.run("codex", ["plugin", action, `${name}@${from}`]);
    if (code !== 0) state.errors.push(ctx.t("syncCodex", { name, action }));
    return code === 0;
  };

  for (const [name, from] of Object.entries(state.codex)) {
    if (state.plugins[name] && from === marketplace) continue;
    if (!(await codexPlugin("remove", name, from))) continue;
    delete state.codex[name];
    ctx.out(ctx.t("syncRemoved", { name }));
  }

  const installed = await installedInCodex(ctx, marketplace);
  for (const [name, { version }] of Object.entries(state.plugins)) {
    // Even when the add fails: it may leave something behind.
    state.codex[name] = marketplace;
    if (installed.get(name) === version && !changed.has(name)) continue;
    if (await codexPlugin("add", name, marketplace)) ctx.out(ctx.t("syncAdded", { name, version }));
  }
}

/** Name to version. Empty when Codex does not say, and then every plugin is added again. */
async function installedInCodex(ctx: Context, marketplace: string): Promise<Map<string, string>> {
  const { stdout } = await ctx.run("codex", ["plugin", "list", "--json"]);
  try {
    const { installed } = JSON.parse(stdout) as {
      installed: { name: string; marketplaceName: string; version: string }[];
    };
    return new Map(installed.filter((p) => p.marketplaceName === marketplace).map((p) => [p.name, p.version]));
  } catch {
    return new Map();
  }
}

async function removeOldFolders(ctx: Context, state: State): Promise<void> {
  const root = halaDir(ctx, "plugins");
  for (const name of await readdir(root).catch(() => [])) {
    const kept = state.plugins[name]?.version;
    if (kept === undefined) {
      await rm(join(root, name), { recursive: true, force: true });
      continue;
    }
    for (const version of await readdir(join(root, name))) {
      if (version !== kept) await rm(join(root, name, version), { recursive: true, force: true });
    }
  }
}
