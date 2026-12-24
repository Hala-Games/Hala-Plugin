import { execFile, spawn } from "node:child_process";
import { homedir, hostname } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

import { type Locale, readLocale, translator } from "./messages.ts";

export const HUB_URL = "https://hub.halagames.com";
export const API_URL = "https://api.halagames.com/library";
/** Also the OAuth resource of the token (D-LIB-09). */
export const LIBRARY_URL = "https://library.halagames.com";

export type RunResult = { code: number; stdout: string; stderr: string };
/** What a shell says when it cannot find the command. */
export const NOT_FOUND = 127;

/** Everything a command takes from the machine, so that a test can replace it. */
export type Context = {
  env: NodeJS.ProcessEnv;
  home: string;
  platform: NodeJS.Platform;
  hostname: string;
  fetch: typeof fetch;
  /** Never throws: a command that is not there is `NOT_FOUND`. */
  run(command: string, args: string[], options?: { input?: string; timeoutMs?: number }): Promise<RunResult>;
  /** False when no browser could be started. */
  openBrowser(url: string): Promise<boolean>;
  sleep(ms: number): Promise<unknown>;
  /** The command line that starts this CLI again. */
  self: string[];
  out(line: string): void;
  err(line: string): void;
  t: ReturnType<typeof translator>;
};

/** An error whose message is for the user; `exitCode` 2 means "log in again". */
export class CliError extends Error {
  readonly exitCode: number;
  constructor(message: string, exitCode = 1) {
    super(message);
    this.exitCode = exitCode;
  }
}

export const loginRequired = (ctx: Context) => new CliError(ctx.t("loginRequired"), 2);

export async function systemContext(): Promise<Context> {
  const { env, platform } = process;
  const locale: Locale = await readLocale(env, platform, run);
  // In a compiled binary the script is inside the executable.
  const script = process.argv[1] ?? "";
  return {
    env,
    platform,
    home: homedir(),
    hostname: hostname(),
    fetch,
    run,
    openBrowser: (url) => openBrowser(url, platform),
    sleep: delay,
    self: /\$bunfs|~BUN/.test(script) ? [process.execPath] : [process.execPath, script],
    out: (line) => console.log(line),
    err: (line) => console.error(line),
    t: translator(locale),
  };
}

const run: Context["run"] = (command, args, { input, timeoutMs = 60_000 } = {}) =>
  new Promise((resolve) => {
    // npm installs these two as `.cmd` files, which Windows starts through a shell
    // only. Their arguments never hold a space: see `readCatalog`.
    const shell = process.platform === "win32" && ["claude", "codex", "hala"].includes(command);
    const child = execFile(command, args, { timeout: timeoutMs, shell, windowsHide: true }, (error, stdout, stderr) => {
      const code = error === null ? 0 : error.code === "ENOENT" ? NOT_FOUND : typeof error.code === "number" ? error.code : 1;
      // cmd.exe answers 1 for a command that is not there.
      const missing = shell && code === 1 && /is not recognized/.test(stderr);
      resolve({ code: missing ? NOT_FOUND : code, stdout, stderr });
    });
    // The command may end before it has read everything.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input ?? "");
  });

function openBrowser(url: string, platform: NodeJS.Platform): Promise<boolean> {
  const [command, ...args] =
    platform === "darwin"
      ? ["open", url]
      : platform === "win32"
        ? ["rundll32", "url.dll,FileProtocolHandler", url]
        : ["xdg-open", url];
  return new Promise((resolve) => {
    const child = spawn(command as string, args, { detached: true, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
    child.unref();
    // Some openers run for as long as the browser does.
    setTimeout(() => resolve(true), 1500);
  });
}
