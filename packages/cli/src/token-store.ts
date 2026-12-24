import { rm } from "node:fs/promises";

import { CliError, type Context, NOT_FOUND } from "./context.ts";
import { halaDir, isObject, readText, writeFileAtomic } from "./files.ts";

/** `expiresAt` is in ms since the epoch. */
export type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };

const SERVICE = "halagames-library-cli";
const ACCOUNT = "default";
/** A keychain that waits for somebody to unlock it counts as none. */
const TIMEOUT = { timeoutMs: 5000 };

type Keychain = {
  /** Null when it has nothing, or when the machine has no keychain; throws when it does not answer. */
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

const bunSecrets = () => (globalThis as { Bun?: { secrets?: BunSecrets } }).Bun?.secrets;

/**
 * False for the script on Windows: Node cannot reach the Credential Manager, and a
 * file is only for a machine without a keychain, which Windows never is.
 */
export const canKeepTokens = ({ platform }: Context) => platform !== "win32" || bunSecrets() !== undefined;

function keychain(ctx: Context): Keychain | null {
  const { platform, run } = ctx;
  const unreadable = () => new CliError(ctx.t("keychainUnreadable"));
  if (platform === "darwin") {
    // Through `security`, not `Bun.secrets`: macOS ties an item to the program that
    // made it, and would ask for permission after every update of `hala`.
    const item = ["-a", ACCOUNT, "-s", SERVICE];
    return {
      get: async () => {
        const { code, stdout } = await run("security", ["find-generic-password", ...item, "-w"], TIMEOUT);
        if (code === 0) return stdout.trim();
        // errSecItemNotFound
        if (code === 44 || code === NOT_FOUND) return null;
        throw unreadable();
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
        const { code, stdout, stderr } = await run("secret-tool", ["lookup", ...item], TIMEOUT);
        if (code === 0) return stdout.trim();
        // It says nothing when there is no such item. A server has no secret service at all.
        const isEmpty = code === 1 && (stderr.trim() === "" || /D-Bus|not provided by any/.test(stderr));
        if (isEmpty || code === NOT_FOUND) return null;
        throw unreadable();
      },
      set: (value) => run("secret-tool", ["store", "--label=Hala Library CLI", ...item], { ...TIMEOUT, input: value }),
      delete: () => run("secret-tool", ["clear", ...item], TIMEOUT),
    };
  }
  const secrets = bunSecrets();
  if (platform !== "win32" || !secrets) return null;
  const key = { service: SERVICE, name: ACCOUNT };
  return {
    get: () =>
      secrets.get(key).catch(() => {
        throw unreadable();
      }),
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

/** In the file: nobody is logged in, whatever the keychain still has. */
const LOGGED_OUT = "logged-out";

/**
 * A file, when there is one, is all that counts: it is there only while the
 * keychain refuses to save or to delete, so what the keychain has is older.
 */
export async function loadTokens(ctx: Context): Promise<Tokens | null> {
  const file = await readText(credentialsFile(ctx));
  return decode(file ?? (await keychain(ctx)?.get()) ?? null);
}

export async function saveTokens(ctx: Context, tokens: Tokens): Promise<void> {
  const value = encode(tokens);
  const chain = keychain(ctx);
  if (chain) {
    await chain.set(value);
    // Read back: `security -i` succeeds even when its command failed.
    if ((await chain.get().catch(() => null)) === value) {
      await rm(credentialsFile(ctx), { force: true });
      return;
    }
  }
  await writeFileAtomic(credentialsFile(ctx), value, 0o600);
}

/**
 * Nobody is logged in after this, always. False when the keychain may still have
 * tokens: then a file stays, which keeps them from being used.
 */
export async function clearTokens(ctx: Context): Promise<boolean> {
  await writeFileAtomic(credentialsFile(ctx), LOGGED_OUT, 0o600);
  const chain = keychain(ctx);
  await chain?.delete();
  const isGone = !chain || (await chain.get().then((value) => value === null, () => false));
  if (isGone) await rm(credentialsFile(ctx), { force: true });
  return isGone;
}
