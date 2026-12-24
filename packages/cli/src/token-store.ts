import { rm } from "node:fs/promises";

import type { Context } from "./context.ts";
import { halaDir, isObject, readText, writeFileAtomic } from "./files.ts";

/** `expiresAt` is in ms since the epoch. */
export type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };

const SERVICE = "halagames-library-cli";
const ACCOUNT = "default";
/** A keychain that waits for somebody to unlock it counts as none. */
const TIMEOUT = { timeoutMs: 5000 };

type Keychain = {
  get(): Promise<string | null>;
  set(value: string): Promise<unknown>;
  delete(): Promise<unknown>;
};

/** `Bun.secrets`, the only way to the Windows Credential Manager without a native module. */
type BunSecrets = {
  get(key: { service: string; name: string }): Promise<string | null>;
  set(entry: { service: string; name: string; value: string }): Promise<void>;
  delete(key: { service: string; name: string }): Promise<boolean>;
};

function keychain({ platform, run }: Context): Keychain | null {
  if (platform === "darwin") {
    // Through `security`, not `Bun.secrets`: macOS ties an item to the program that
    // made it, and would ask for permission after every update of `hala`.
    const item = ["-a", ACCOUNT, "-s", SERVICE];
    return {
      get: async () => {
        const { code, stdout } = await run("security", ["find-generic-password", ...item, "-w"], TIMEOUT);
        return code === 0 ? stdout.trim() : null;
      },
      // On stdin: other users can read the arguments of a process.
      set: (value) =>
        run("security", ["-i"], { ...TIMEOUT, input: `add-generic-password -U ${item.join(" ")} -w ${value}\n` }),
      delete: () => run("security", ["delete-generic-password", ...item], TIMEOUT),
    };
  }
  if (platform === "linux") {
    const item = ["service", SERVICE, "account", ACCOUNT];
    return {
      get: async () => {
        const { code, stdout } = await run("secret-tool", ["lookup", ...item], TIMEOUT);
        return code === 0 ? stdout.trim() : null;
      },
      set: (value) => run("secret-tool", ["store", "--label=Hala Library CLI", ...item], { ...TIMEOUT, input: value }),
      delete: () => run("secret-tool", ["clear", ...item], TIMEOUT),
    };
  }
  const secrets = (globalThis as { Bun?: { secrets?: BunSecrets } }).Bun?.secrets;
  if (platform !== "win32" || !secrets) return null;
  const key = { service: SERVICE, name: ACCOUNT };
  return {
    get: () => secrets.get(key).catch(() => null),
    set: (value) => secrets.set({ ...key, value }).catch(() => {}),
    delete: () => secrets.delete(key).catch(() => {}),
  };
}

const credentialsFile = (ctx: Context) => halaDir(ctx, "credentials");

// base64url: needs no quoting in the `security` command.
const encode = (tokens: Tokens) => Buffer.from(JSON.stringify(tokens)).toString("base64url");

function decode(text: string | null): Tokens | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(Buffer.from(text.trim(), "base64url").toString("utf8"));
    if (!isObject(value)) return null;
    const { accessToken, refreshToken, expiresAt } = value;
    if (typeof accessToken !== "string" || typeof refreshToken !== "string" || typeof expiresAt !== "number") return null;
    return { accessToken, refreshToken, expiresAt };
  } catch {
    return null;
  }
}

/**
 * The file first: it is there only while the keychain refuses to save, so what the
 * keychain has is older, and sending an old refresh token ends the login.
 */
export async function loadTokens(ctx: Context): Promise<Tokens | null> {
  return decode(await readText(credentialsFile(ctx))) ?? decode((await keychain(ctx)?.get()) ?? null);
}

export async function saveTokens(ctx: Context, tokens: Tokens): Promise<void> {
  const value = encode(tokens);
  const chain = keychain(ctx);
  if (chain) {
    await chain.set(value);
    // Read back: `security -i` succeeds even when its command failed.
    if ((await chain.get()) === value) {
      await rm(credentialsFile(ctx), { force: true });
      return;
    }
  }
  await writeFileAtomic(credentialsFile(ctx), value, 0o600);
}

export async function clearTokens(ctx: Context): Promise<void> {
  await rm(credentialsFile(ctx), { force: true });
  await keychain(ctx)?.delete();
}
