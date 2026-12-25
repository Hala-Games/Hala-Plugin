import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { accessToken, accessTokenInTime, authorized, login, logout, serverError } from "./auth.ts";
import { claudePlugins, setupClaude } from "./claude.ts";
import { API_URL, CliError, type Context } from "./context.ts";
import { check, publish } from "./publish.ts";
import { scheduleSync } from "./schedule.ts";
import { hasCodex, readState, sync } from "./sync.ts";
import { canKeepTokens } from "./token-store.ts";

/** Runs one command and returns the exit code: 2 means "log in again". */
export async function main(args: string[], ctx: Context, version: string): Promise<number> {
  try {
    const run = parse(args, ctx, version);
    if (!run) {
      ctx.err(ctx.t("usage"));
      return 1;
    }
    if (!canKeepTokens(ctx)) throw new CliError(ctx.t("windowsProgram"));
    await run();
    return 0;
  } catch (error) {
    ctx.err(error instanceof CliError ? error.message : `hala: ${error instanceof Error ? error.message : "error"}`);
    return error instanceof CliError ? error.exitCode : 1;
  }
}

/** Null when the command line is not one of the usage. */
function parse(args: string[], ctx: Context, version: string): (() => Promise<void>) | null {
  let parsed: ReturnType<typeof read>;
  try {
    parsed = read(args);
  } catch {
    return null;
  }
  const { values, positionals } = parsed;
  const [command, folder] = positionals;
  if (command === "publish" && folder && positionals.length === 2) {
    return () => publish(ctx, resolve(folder), values);
  }
  if (command === "check" && folder && positionals.length === 2) return () => check(ctx, resolve(folder));
  if (values.version) return async () => ctx.out(version);
  if (values.help) return async () => ctx.out(ctx.t("usage"));
  switch (positionals.join(" ")) {
    case "login":
      return () => login(ctx, { device: values.device ?? false });
    case "logout":
      return () => logout(ctx);
    case "auth header":
      return async () => ctx.out(JSON.stringify({ Authorization: `Bearer ${await accessTokenInTime(ctx)}` }));
    // Not in the usage: `auth header` starts it.
    case "auth refresh":
      return async () => void (await accessToken(ctx));
    case "status":
      return () => status(ctx);
    case "sync":
      return () => sync(ctx);
    case "setup claude":
      return () => setupClaude(ctx);
    case "setup codex":
      return () => setupCodex(ctx);
    default:
      return null;
  }
}

const read = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      device: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
      space: { type: "string" },
      clearance: { type: "string" },
      item: { type: "string" },
      note: { type: "string" },
    },
  });

async function setupCodex(ctx: Context): Promise<void> {
  if (!(await hasCodex(ctx))) throw new CliError(ctx.t("syncCodexMissing"));
  let failure: unknown;
  try {
    await sync(ctx);
  } catch (error) {
    // One plugin that did not come down is for the next sync; no login is not.
    if (!(error instanceof CliError) || error.exitCode === 2) throw error;
    failure = error;
  }
  await scheduleSync(ctx);
  if (failure) throw failure;
}

async function status(ctx: Context): Promise<void> {
  let problem: CliError | null = null;
  try {
    await account(ctx);
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    problem = error;
  }

  const { plugins, lastSync, errors } = await readState(ctx);
  const list = (names: string[]) => names.join(", ") || ctx.t("none");
  const codex = Object.entries(plugins).map(([name, { version }]) => `${name} ${version}`);
  ctx.out(ctx.t("statusPlugins", { client: "Codex", plugins: list(codex) }));
  const claude = await claudePlugins(ctx);
  if (claude) ctx.out(ctx.t("statusPlugins", { client: "Claude Code", plugins: list(claude) }));
  ctx.out(ctx.t("statusLastSync", { time: lastSync ? new Date(lastSync).toLocaleString() : ctx.t("never") }));
  if (errors.length > 0) ctx.out([ctx.t("statusLastError"), ...errors].join("\n  "));
  if (problem) throw problem;
}

async function account(ctx: Context): Promise<void> {
  const url = `${API_URL}/spaces`;
  const response = await authorized(ctx, url);
  if (response.status !== 200) throw serverError(ctx, url, response.status);
  const { viewer } = (await response.json()) as {
    viewer: { user: { id: string; name: string | null }; clearance: 1 | 2 | 3; role: "member" | "admin" };
  };
  const role = ctx.t(viewer.role === "admin" ? "roleAdmin" : "roleMember");
  // The name is null when the hub does not answer the Library; the id is always there.
  const name = (viewer.user.name || viewer.user.id).replace(/\p{C}/gu, "");
  ctx.out(ctx.t("statusAccount", { name, role }));
  ctx.out(ctx.t("statusClearance", { clearance: ctx.t(`clearance${viewer.clearance}`) }));
}
