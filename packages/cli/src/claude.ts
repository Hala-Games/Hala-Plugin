import { join } from "node:path";

import { type Context, LIBRARY_URL, NOT_FOUND } from "./context.ts";
import { isObject, readJsonObject, writeFileAtomic } from "./files.ts";

const settingsFile = (ctx: Context) => join(ctx.env.CLAUDE_CONFIG_DIR || join(ctx.home, ".claude"), "settings.json");

/** D-LIB-20: `claude plugin marketplace add` cannot take a header, the settings can. */
const MARKETPLACE = {
  source: { source: "url", url: `${LIBRARY_URL}/claude/marketplace.json`, headersHelper: "hala auth header" },
  autoUpdate: true,
};

const marketplacesOf = (settings: Record<string, unknown>) =>
  isObject(settings.extraKnownMarketplaces) ? settings.extraKnownMarketplaces : {};

export const hasClaudeMarketplace = async (ctx: Context) =>
  marketplacesOf(await readJsonObject(ctx, settingsFile(ctx))).hala !== undefined;

export async function setupClaude(ctx: Context): Promise<void> {
  const path = settingsFile(ctx);
  const settings = await readJsonObject(ctx, path);
  const extraKnownMarketplaces = { ...marketplacesOf(settings), hala: MARKETPLACE };
  await writeFileAtomic(path, `${JSON.stringify({ ...settings, extraKnownMarketplaces }, null, 2)}\n`);
  ctx.out(ctx.t("claudeReady", { path }));
  if ((await ctx.run("hala", ["--version"])).code === NOT_FOUND) ctx.err(ctx.t("notOnPath"));
}

/** `name version` of what Claude Code has from the Library; null without Claude Code. */
export async function claudePlugins(ctx: Context): Promise<string[] | null> {
  const { code, stdout } = await ctx.run("claude", ["plugin", "list", "--json"], { timeoutMs: 15_000 });
  if (code !== 0) return null;
  try {
    const plugins = JSON.parse(stdout) as { id: string; version: string }[];
    return plugins
      .filter(({ id }) => id.endsWith("@hala"))
      .map(({ id, version }) => `${id.slice(0, -"@hala".length)} ${version}`);
  } catch {
    return null;
  }
}
