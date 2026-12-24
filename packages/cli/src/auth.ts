import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { CliError, type Context, HUB_URL, LIBRARY_URL, loginRequired } from "./context.ts";
import { isObject, withLock } from "./files.ts";
import { clearTokens, loadTokens, saveTokens, type Tokens } from "./token-store.ts";

// Contract: Halagames-Auth `docs/identity-contract.md`, "Token Library".
const OAUTH = `${HUB_URL}/auth-service/v1/oauth`;
const CLIENT_ID = "hala-cli";
const SCOPE = "library:read library:write";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
const LOGIN_TIMEOUT_MS = 5 * 60_000;
/** A token this close to its end could expire on the way. */
const EXPIRY_MARGIN_MS = 60_000;

/** `fetch` that tells the user which host is down. Never follows a redirect: it holds a token. */
export async function request(ctx: Context, url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await ctx.fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000), ...init });
  } catch {
    throw new CliError(ctx.t("network", { host: new URL(url).host }));
  }
}

async function postForm(ctx: Context, path: string, form: Record<string, string>) {
  const response = await request(ctx, `${OAUTH}/${path}`, { method: "POST", body: new URLSearchParams(form) });
  const body: unknown = await response.json().catch(() => null);
  return { status: response.status, body: isObject(body) ? body : {} };
}

function readTokens(ctx: Context, body: Record<string, unknown>): Tokens {
  const { access_token, refresh_token, expires_in } = body;
  if (typeof access_token !== "string" || typeof refresh_token !== "string" || typeof expires_in !== "number") {
    throw new CliError(ctx.t("loginFailed", { reason: "invalid_response" }));
  }
  return { accessToken: access_token, refreshToken: refresh_token, expiresAt: Date.now() + expires_in * 1000 };
}

const isFresh = (tokens: Tokens) => tokens.expiresAt - Date.now() > EXPIRY_MARGIN_MS;

/** Each refresh token works once, and a second use ends the login: one process at a time. */
const withTokens = <T>(ctx: Context, work: () => Promise<T>) => withLock(ctx, "credentials", 90_000, work);

/** A token that works for at least another minute. */
export async function accessToken(ctx: Context): Promise<string> {
  const tokens = await loadTokens(ctx);
  if (!tokens) throw loginRequired(ctx);
  if (isFresh(tokens)) return tokens.accessToken;
  return withTokens(ctx, async () => {
    // Another process may have refreshed it while this one waited.
    const current = await loadTokens(ctx);
    if (!current) throw loginRequired(ctx);
    if (isFresh(current)) return current.accessToken;
    const { status, body } = await postForm(ctx, "token", {
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
      client_id: CLIENT_ID,
    });
    if (status === 400 && body.error === "invalid_grant") {
      await clearTokens(ctx);
      throw loginRequired(ctx);
    }
    if (status !== 200) throw serverError(ctx, OAUTH, status);
    const renewed = readTokens(ctx, body);
    await saveTokens(ctx, renewed);
    return renewed.accessToken;
  });
}

/** What `auth header` may take (AC-11.2), with some of the 2 seconds left to start and to end. */
const HEADER_DEADLINE_MS = 1700;

/**
 * As `accessToken`, but never late. The refresh runs in a process of its own: it
 * goes on after the deadline, because a refresh token whose answer nobody keeps
 * ends the login. The next call finds the new token.
 */
export async function accessTokenInTime(ctx: Context): Promise<string> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    const late = () => reject(new CliError(ctx.t("headerLate")));
    timer = setTimeout(late, Math.max(0, HEADER_DEADLINE_MS - ctx.elapsed()));
  });
  try {
    return await Promise.race([freshOrRefreshed(ctx), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

async function freshOrRefreshed(ctx: Context): Promise<string> {
  const tokens = await loadTokens(ctx);
  if (!tokens) throw loginRequired(ctx);
  if (isFresh(tokens)) return tokens.accessToken;
  const exitCode = await ctx.detach(["auth", "refresh"]);
  if (exitCode === 2) throw loginRequired(ctx);
  const renewed = exitCode === 0 ? await loadTokens(ctx) : null;
  if (!renewed) throw new CliError(ctx.t("refreshFailed"));
  return renewed.accessToken;
}

export const serverError = (ctx: Context, url: string, status: number) =>
  new CliError(ctx.t("serverError", { host: new URL(url).host, status }));

/** A call to the Library as the user. A 401 is "log in again". */
export async function authorized(ctx: Context, url: string, init: RequestInit = {}): Promise<Response> {
  const authorization = `Bearer ${await accessToken(ctx)}`;
  const response = await request(ctx, url, { ...init, headers: { authorization } });
  if (response.status === 401) throw loginRequired(ctx);
  return response;
}

const revoke = async (ctx: Context, { refreshToken }: Tokens) =>
  (await postForm(ctx, "revoke", { token: refreshToken, client_id: CLIENT_ID })).status === 200;

/** The hub shows it in the list of connected apps: 1 to 60 characters, no control character. */
const deviceName = (ctx: Context) => ctx.hostname.replace(/\p{C}/gu, "").trim().slice(0, 60).trim() || "hala";

const hasBrowser = ({ env, platform }: Context) =>
  !env.SSH_CONNECTION && (platform !== "linux" || Boolean(env.DISPLAY || env.WAYLAND_DISPLAY));

export async function login(ctx: Context, { device }: { device: boolean }): Promise<void> {
  const tokens = (device || !hasBrowser(ctx) ? null : await browserLogin(ctx)) ?? (await deviceLogin(ctx));
  const previous = await withTokens(ctx, async () => {
    const old = await loadTokens(ctx).catch(() => null);
    await saveTokens(ctx, tokens);
    return old;
  });
  // The hub allows 20 connections. One that stays behind there does no other harm.
  if (previous) await revoke(ctx, previous).catch(() => {});
  ctx.out(ctx.t("loginDone"));
}

export async function logout(ctx: Context): Promise<void> {
  const problems = await withTokens(ctx, async () => {
    // Undefined when the keychain does not say, and then nobody can be told either.
    const tokens = await loadTokens(ctx).catch(() => undefined);
    // Also without tokens: an earlier logout may have left some in the keychain.
    const cleared = await clearTokens(ctx);
    const revoked = tokens ? await revoke(ctx, tokens).catch(() => false) : tokens === null;
    if (tokens === null && cleared) return null;
    return [...(cleared ? [] : [ctx.t("logoutNotCleared")]), ...(revoked ? [] : [ctx.t("logoutNotRevoked")])];
  });
  if (problems?.length) throw new CliError(problems.join("\n"));
  ctx.out(ctx.t(problems ? "logoutDone" : "notLoggedIn"));
}

/** PKCE with a loopback redirect (RFC 8252). Null when no browser opens. */
async function browserLogin(ctx: Context): Promise<Tokens | null> {
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  const callback = await listenForCallback(ctx, state);
  try {
    const url = `${OAUTH}/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: callback.redirectUri,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource: LIBRARY_URL,
      scope: SCOPE,
      state,
      device_name: deviceName(ctx),
    })}`;
    ctx.out(ctx.t("loginOpen", { url }));
    if (!(await ctx.openBrowser(url))) return null;
    const { status, body } = await postForm(ctx, "token", {
      grant_type: "authorization_code",
      code: await callback.code,
      code_verifier: verifier,
      redirect_uri: callback.redirectUri,
      client_id: CLIENT_ID,
      resource: LIBRARY_URL,
    });
    if (status !== 200) throw new CliError(ctx.t("loginFailed", { reason: String(body.error ?? status) }));
    return readTokens(ctx, body);
  } finally {
    callback.close();
  }
}

async function listenForCallback(ctx: Context, state: string) {
  let resolve: (code: string) => void = () => {};
  let reject: (error: CliError) => void = () => {};
  const code = new Promise<string>((onCode, onError) => {
    resolve = onCode;
    reject = onError;
  });
  // It can fail before anybody waits for it.
  code.catch(() => {});
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const params = url.searchParams;
    // Any page can call this port. Only the hub knows the state.
    if (req.method !== "GET" || url.pathname !== "/callback" || params.get("state") !== state) {
      res.writeHead(404).end();
      return;
    }
    const received = params.get("code");
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(ctx.t(received ? "loginPage" : "loginPageFailed"));
    if (received) resolve(received);
    else if (params.get("error") === "access_denied") reject(new CliError(ctx.t("loginDenied")));
    else reject(new CliError(ctx.t("loginFailed", { reason: "no_code" })));
  });
  await new Promise<void>((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  const timer = setTimeout(() => reject(new CliError(ctx.t("loginExpired"))), LOGIN_TIMEOUT_MS);
  return {
    code,
    redirectUri: `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`,
    close: () => {
      clearTimeout(timer);
      server.close();
      server.closeIdleConnections();
    },
  };
}

/** RFC 8628. */
async function deviceLogin(ctx: Context): Promise<Tokens> {
  const { status, body } = await postForm(ctx, "device_authorization", {
    client_id: CLIENT_ID,
    scope: SCOPE,
    resource: LIBRARY_URL,
    device_name: deviceName(ctx),
  });
  if (status !== 200) throw new CliError(ctx.t("loginFailed", { reason: String(body.error ?? status) }));
  ctx.out(ctx.t("loginDevice", { url: String(body.verification_uri), code: String(body.user_code) }));

  let interval = Number(body.interval) || 5;
  let remaining = Number(body.expires_in) || 600;
  while (remaining > 0) {
    await ctx.sleep(interval * 1000);
    remaining -= interval;
    const poll = await postForm(ctx, "token", {
      grant_type: DEVICE_GRANT,
      device_code: String(body.device_code),
      client_id: CLIENT_ID,
    }).catch(() => null);
    // The network can come back before the code expires.
    if (poll === null || poll.status >= 500 || poll.body.error === "authorization_pending") continue;
    if (poll.status === 200) return readTokens(ctx, poll.body);
    if (poll.body.error === "slow_down") interval += 5;
    else if (poll.body.error === "access_denied") throw new CliError(ctx.t("loginDenied"));
    else if (poll.body.error === "expired_token") break;
    else throw new CliError(ctx.t("loginFailed", { reason: String(poll.body.error ?? poll.status) }));
  }
  throw new CliError(ctx.t("loginExpired"));
}
