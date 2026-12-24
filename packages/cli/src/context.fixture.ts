import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished, vi } from "vitest";

import { type Context, NOT_FOUND, type RunResult } from "./context.ts";
import { main } from "./main.ts";
import { type Locale, translator } from "./messages.ts";
import { saveTokens } from "./token-store.ts";

type Route = (request: { url: URL; init: RequestInit; form: URLSearchParams }) => Response | Promise<Response>;
type Command = (args: string[], input?: string) => Partial<RunResult>;

/**
 * A machine with an empty home and nothing installed. `routes` is keyed by
 * `METHOD url` without the query; `commands` by the name of the program.
 */
export function machine({ locale = "en" as Locale, platform = "linux" as NodeJS.Platform, env = {} } = {}) {
  const home = mkdtempSync(join(tmpdir(), "hala-"));
  onTestFinished(() => rmSync(home, { recursive: true, force: true }));
  const routes: Record<string, Route> = {};
  const commands: Record<string, Command> = {};
  const requests: { key: string; authorization: string | null }[] = [];
  const ran: string[] = [];
  const opened: string[] = [];
  const slept: number[] = [];
  const out: string[] = [];
  const err: string[] = [];

  const ctx: Context = {
    env,
    home,
    platform,
    hostname: "test-mac",
    fetch: (async (input: string, init: RequestInit = {}) => {
      const url = new URL(input);
      const key = `${init.method ?? "GET"} ${url.origin}${url.pathname}`;
      requests.push({ key, authorization: new Headers(init.headers).get("authorization") });
      const route = routes[key];
      if (!route) throw new TypeError(`fetch failed: ${key}`);
      return route({ url, init, form: init.body instanceof URLSearchParams ? init.body : new URLSearchParams() });
    }) as typeof fetch,
    run: async (command, args, { input } = {}) => {
      ran.push([command, ...args].join(" "));
      const result = commands[command]?.(args, input) ?? { code: NOT_FOUND };
      return { code: 0, stdout: "", stderr: "", ...result };
    },
    openBrowser: async (url) => opened.push(url) > 0,
    sleep: async (ms) => slept.push(ms),
    elapsed: () => 0,
    detach: (args) => hala(...args),
    self: ["/opt/hala"],
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    t: translator(locale),
  };
  const hala = (...args: string[]) => main(args, ctx, "1.2.3");
  return { ctx, home, routes, commands, requests, ran, opened, slept, out, err, hala };
}

export type Machine = ReturnType<typeof machine>;

export const OAUTH = "https://hub.halagames.com/auth-service/v1/oauth";
export const API = "https://api.halagames.com/library";
export const LIBRARY = "https://library.halagames.com";

// Not the shape of a real token, so that no scanner takes them for one.
export const logIn = (ctx: Context, expiresInMs = 900_000) =>
  saveTokens(ctx, { accessToken: "access-1", refreshToken: "refresh-1", expiresAt: Date.now() + expiresInMs });

export const tokenAnswer = (n: number) =>
  Response.json({ access_token: `access-${n}`, token_type: "Bearer", expires_in: 900, refresh_token: `refresh-${n}` });

/** The Credential Manager, as the program for Windows sees it, with a login in it. */
export async function windowsCredentials({ ctx }: Machine): Promise<Map<string, string>> {
  const saved = new Map<string, string>();
  vi.stubGlobal("Bun", {
    secrets: {
      get: async ({ service }: { service: string }) => saved.get(service) ?? null,
      set: async ({ service, value }: { service: string; value: string }) => void saved.set(service, value),
      delete: async ({ service }: { service: string }) => saved.delete(service),
    },
  });
  onTestFinished(() => void vi.unstubAllGlobals());
  await logIn(ctx);
  return saved;
}
