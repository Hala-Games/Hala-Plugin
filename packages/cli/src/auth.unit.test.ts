import { createHash } from "node:crypto";
import { existsSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { API, logIn, machine, OAUTH, tokenAnswer } from "./context.fixture.ts";
import { loadTokens } from "./token-store.ts";

const TOKEN = `POST ${OAUTH}/token`;
const REVOKE = `POST ${OAUTH}/revoke`;
const DEVICE = `POST ${OAUTH}/device_authorization`;
const refusal = (error: string, status = 400) => Response.json({ error }, { status });

describe("hala auth header (AC-11.2)", () => {
  it("prints the header of a live token without a request", async () => {
    const m = machine();
    await logIn(m.ctx);
    const startedAt = performance.now();
    expect(await m.hala("auth", "header")).toBe(0);
    expect(performance.now() - startedAt).toBeLessThan(2000);
    expect(m.out).toEqual(['{"Authorization":"Bearer access-1"}']);
    expect(m.requests).toEqual([]);
  });

  it("refreshes an expired token and keeps the new pair", async () => {
    const m = machine();
    await logIn(m.ctx, -1);
    m.routes[TOKEN] = ({ form }) => {
      expect(Object.fromEntries(form)).toEqual({
        grant_type: "refresh_token",
        refresh_token: "refresh-1",
        client_id: "hala-cli",
      });
      return tokenAnswer(2);
    };
    expect(await m.hala("auth", "header")).toBe(0);
    expect(m.out).toEqual(['{"Authorization":"Bearer access-2"}']);
    expect(await loadTokens(m.ctx)).toMatchObject({ accessToken: "access-2", refreshToken: "refresh-2" });
  });

  it("sends a refresh token once when two commands need it: a second use ends the login", async () => {
    const m = machine();
    await logIn(m.ctx, -1);
    m.routes[TOKEN] = async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return tokenAnswer(2);
    };
    expect(await Promise.all([m.hala("auth", "header"), m.hala("auth", "header")])).toEqual([0, 0]);
    expect(m.requests).toHaveLength(1);
    expect(new Set(m.out)).toEqual(new Set(['{"Authorization":"Bearer access-2"}']));
  });

  it("goes on after a lock that a dead process left", async () => {
    const m = machine();
    await logIn(m.ctx, -1);
    m.routes[TOKEN] = () => tokenAnswer(2);
    const lock = join(m.home, ".hala", "credentials.lock");
    writeFileSync(lock, "");
    utimesSync(lock, 0, 0);
    expect(await m.hala("auth", "header")).toBe(0);
    expect(existsSync(lock)).toBe(false);
  });

  it("exits with 2 and an empty stdout without a login", async () => {
    const m = machine();
    expect(await m.hala("auth", "header")).toBe(2);
    expect(m.out).toEqual([]);
    expect(m.err).toEqual(["You need to log in again. Run: hala login"]);
  });

  it("exits with 2 and forgets the tokens when the refresh token is dead", async () => {
    const m = machine();
    await logIn(m.ctx, -1);
    m.routes[TOKEN] = () => refusal("invalid_grant");
    expect(await m.hala("auth", "header")).toBe(2);
    expect(m.out).toEqual([]);
    expect(await loadTokens(m.ctx)).toBeNull();
  });

  it.each([
    ["the hub is down", () => refusal("server_error", 503)],
    ["there is no network", () => Promise.reject(new TypeError("fetch failed"))],
  ])("exits with 1 and keeps the login when %s", async (_, route) => {
    const m = machine();
    await logIn(m.ctx, -1);
    m.routes[TOKEN] = route;
    expect(await m.hala("auth", "header")).toBe(1);
    expect(await loadTokens(m.ctx)).toMatchObject({ refreshToken: "refresh-1" });
  });
});

describe("hala login", () => {
  const desktop = () => machine({ platform: "darwin" });

  it("logs in through the browser with PKCE and a loopback redirect", async () => {
    const m = desktop();
    let challenge = "";
    m.ctx.openBrowser = async (link) => {
      const { origin, pathname, searchParams } = new URL(link);
      expect(origin + pathname).toBe(`${OAUTH}/authorize`);
      const { code_challenge, redirect_uri, state, ...rest } = Object.fromEntries(searchParams);
      expect(rest).toEqual({
        response_type: "code",
        client_id: "hala-cli",
        code_challenge_method: "S256",
        resource: "https://library.halagames.com",
        scope: "library:read library:write",
        device_name: "test-mac",
      });
      expect(redirect_uri).toMatch(/^http:\/\/127\.0\.0\.1:\d{4,5}\/callback$/);
      challenge = code_challenge as string;
      // Somebody else's page cannot end the login.
      expect((await fetch(`${redirect_uri}?code=stolen&state=wrong`)).status).toBe(404);
      expect((await fetch(`${redirect_uri}?code=c-1&state=${state}`)).status).toBe(200);
      return true;
    };
    m.routes[TOKEN] = ({ form }) => {
      expect(form.get("grant_type")).toBe("authorization_code");
      expect(form.get("code")).toBe("c-1");
      expect(createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url")).toBe(challenge);
      return tokenAnswer(1);
    };
    expect(await m.hala("login")).toBe(0);
    expect(await loadTokens(m.ctx)).toMatchObject({ accessToken: "access-1" });
    expect([...m.out, ...m.err].join("\n")).not.toMatch(/access-1|refresh-1/);
  });

  it("says so when the user refuses", async () => {
    const m = desktop();
    m.ctx.openBrowser = async (link) => {
      const { searchParams } = new URL(link);
      await fetch(`${searchParams.get("redirect_uri")}?error=access_denied&state=${searchParams.get("state")}`);
      return true;
    };
    expect(await m.hala("login")).toBe(1);
    expect(m.err).toEqual(["The request was denied."]);
  });

  it("ends the old login on the hub after a new one", async () => {
    const m = machine();
    await logIn(m.ctx);
    let revoked: string | null = null;
    m.routes[DEVICE] = () => Response.json({ device_code: "d", user_code: "ABCD-EFGH", verification_uri: "u" });
    m.routes[TOKEN] = () => tokenAnswer(2);
    m.routes[REVOKE] = ({ form }) => {
      revoked = form.get("token");
      return new Response();
    };
    expect(await m.hala("login", "--device")).toBe(0);
    expect(revoked).toBe("refresh-1");
    expect(await loadTokens(m.ctx)).toMatchObject({ refreshToken: "refresh-2" });
  });

  const deviceCode = { device_code: "d-1", user_code: "ABCD-EFGH", verification_uri: "https://hub.halagames.com/device" };

  it.each([
    ["--device", ["login", "--device"], desktop],
    ["no display", ["login"], () => machine()],
    ["an SSH session", ["login"], () => machine({ platform: "darwin", env: { SSH_CONNECTION: "1" } })],
    [
      "a browser that does not open",
      ["login"],
      () => {
        const m = desktop();
        m.ctx.openBrowser = async () => false;
        return m;
      },
    ],
  ])("uses a device code with %s", async (_, args, create) => {
    const m = create();
    m.routes[DEVICE] = ({ form }) => {
      expect(form.get("device_name")).toBe("test-mac");
      return Response.json({ ...deviceCode, expires_in: 600, interval: 5 });
    };
    m.routes[TOKEN] = () => tokenAnswer(1);
    expect(await m.hala(...args)).toBe(0);
    expect(m.out.join("\n")).toContain("ABCD-EFGH");
    expect(m.opened).toEqual([]);
  });

  it("waits while the code is pending, slower when told so, and through a network error", async () => {
    const m = machine();
    m.routes[DEVICE] = () => Response.json({ ...deviceCode, expires_in: 600, interval: 5 });
    const answers = [
      () => refusal("authorization_pending"),
      () => refusal("slow_down"),
      () => Promise.reject(new TypeError("fetch failed")),
      () => tokenAnswer(1),
    ];
    m.routes[TOKEN] = () => (answers.shift() as () => Response)();
    expect(await m.hala("login")).toBe(0);
    expect(m.slept).toEqual([5000, 5000, 10_000, 10_000]);
  });

  it.each([
    ["access_denied", "The request was denied."],
    ["expired_token", "The login request expired. Run the command again."],
  ])("stops on %s", async (error, message) => {
    const m = machine();
    m.routes[DEVICE] = () => Response.json({ ...deviceCode, expires_in: 600, interval: 5 });
    m.routes[TOKEN] = () => refusal(error);
    expect(await m.hala("login")).toBe(1);
    expect(m.err).toEqual([message]);
  });

  it("sends a device name that the hub takes", async () => {
    const m = machine();
    m.ctx.hostname = `\u0007${"x".repeat(80)}`;
    m.routes[DEVICE] = ({ form }) => {
      expect(form.get("device_name")).toBe("x".repeat(60));
      return refusal("invalid_client", 401);
    };
    expect(await m.hala("login")).toBe(1);
    expect(m.err).toEqual(["Login failed (invalid_client)."]);
  });
});

describe("hala logout", () => {
  it("revokes the refresh token and deletes the tokens", async () => {
    const m = machine();
    await logIn(m.ctx);
    m.routes[REVOKE] = ({ form }) => {
      expect(form.get("token")).toBe("refresh-1");
      return new Response();
    };
    expect(await m.hala("logout")).toBe(0);
    expect(m.requests).toHaveLength(1);
    expect(await loadTokens(m.ctx)).toBeNull();
  });

  it("deletes the tokens without a network too, and says that the hub does not know", async () => {
    const m = machine();
    await logIn(m.ctx);
    expect(await m.hala("logout")).toBe(1);
    expect(await loadTokens(m.ctx)).toBeNull();
    expect(m.err.join()).toContain("Connected apps");
  });
});

describe("where the tokens are", () => {
  const credentials = (home: string) => join(home, ".hala", "credentials");

  it("a file only its owner reads, without a keychain", async () => {
    const m = machine();
    await logIn(m.ctx);
    expect(statSync(credentials(m.home)).mode & 0o777).toBe(0o600);
  });

  it.each([
    ["darwin", "security"],
    ["linux", "secret-tool"],
  ] as const)("the keychain of %s, never in an argument of %s", async (platform, command) => {
    const m = machine({ platform });
    let saved = "";
    m.commands[command] = (args, input = "") => {
      if (/^(-i|store)$/.test(args[0] as string)) saved = input.split(" -w ").at(-1)?.trim() ?? "";
      return /^(find-generic-password|lookup)$/.test(args[0] as string) ? { stdout: `${saved}\n` } : {};
    };
    await logIn(m.ctx);
    expect(existsSync(credentials(m.home))).toBe(false);
    expect(await loadTokens(m.ctx)).toMatchObject({ accessToken: "access-1" });
    expect(saved).not.toBe("");
    expect(m.ran.join("\n")).not.toContain(saved);
  });

  it("the file when the keychain does not save, and the file wins over what is left there", async () => {
    const m = machine({ platform: "darwin" });
    let stored = "";
    m.commands.security = (args, input = "") => {
      if (args[0] === "-i" && stored === "") stored = input.split(" -w ")[1]?.trim() ?? "";
      return { stdout: stored };
    };
    await logIn(m.ctx);
    m.routes[TOKEN] = () => tokenAnswer(2);
    await logIn(m.ctx, -1);
    expect(await m.hala("auth", "header")).toBe(0);
    expect(existsSync(credentials(m.home))).toBe(true);
    expect(await loadTokens(m.ctx)).toMatchObject({ refreshToken: "refresh-2" });
  });
});

describe("hala status", () => {
  it("shows the role, the clearance, the plugins and the last sync", async () => {
    const m = machine();
    await logIn(m.ctx);
    m.routes[`GET ${API}/spaces`] = () => Response.json({ items: [], viewer: { clearance: 2, role: "member" } });
    m.commands.claude = () => ({
      stdout: JSON.stringify([
        { id: "hala@hala", version: "0.2.0" },
        { id: "other@elsewhere", version: "1.0.0" },
      ]),
    });
    expect(await m.hala("status")).toBe(0);
    expect(m.out).toEqual([
      "Account: logged in, member",
      "Clearance: 2 Internal",
      "Codex plugins: none",
      "Claude Code plugins: hala 0.2.0",
      "Last sync: never",
    ]);
  });

  it("asks for a new login when the token is refused (E-12.1)", async () => {
    const m = machine({ locale: "vi" });
    await logIn(m.ctx);
    m.routes[`GET ${API}/spaces`] = () => refusal("unauthenticated", 401);
    expect(await m.hala("status")).toBe(2);
    expect(m.err.join()).toContain("Cần đăng nhập lại");
  });
});
