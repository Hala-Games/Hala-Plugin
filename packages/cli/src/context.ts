import { type ExecFileException, execFile, spawn } from "node:child_process";
import { homedir, hostname } from "node:os";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";

import { type Locale, readLocale, translator } from "./messages.ts";

export const HUB_URL = "https://hub.halagames.com";
export const API_URL = "https://api.halagames.com/library";
/** Also the OAuth resource of the token (D-LIB-09). */
export const LIBRARY_URL = "https://library.halagames.com";

export type RunResult = { code: number; stdout: string; stderr: string };
/** What a shell says when it cannot find the command. */
export const NOT_FOUND = 127;
/** As `timeout` has it. */
export const TIMED_OUT = 124;

/** Everything a command takes from the machine, so that a test can replace it. */
export type Context = {
  env: NodeJS.ProcessEnv;
  home: string;
  platform: NodeJS.Platform;
  hostname: string;
  fetch: typeof fetch;
  /** Never throws: `NOT_FOUND` for a command that is not there, `TIMED_OUT` for one that was stopped. */
  run(command: string, args: string[], options?: { input?: string; timeoutMs?: number }): Promise<RunResult>;
  /** False when no browser could be started. */
  openBrowser(url: string): Promise<boolean>;
  sleep(ms: number): Promise<unknown>;
  /** Milliseconds since this process started. */
  elapsed(): number;
  /** Runs this CLI in a process that goes on when this one ends, and gives its exit code. */
  detach(args: string[]): Promise<number>;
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
  const self = /\$bunfs|~BUN/.test(script) ? [process.execPath] : [process.execPath, script];
  return {
    env,
    platform,
    home: homedir(),
    hostname: hostname(),
    fetch,
    run,
    openBrowser: (url) => openBrowser(url, platform),
    sleep: delay,
    elapsed: () => performance.now(),
    detach: (args) => detach([...self, ...args]),
    self,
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
      const code = exitCode(error);
      // cmd.exe answers 1 for a command that is not there.
      const missing = shell && code === 1 && /is not recognized/.test(stderr);
      resolve({ code: missing ? NOT_FOUND : code, stdout, stderr });
    });
    // The command may end before it has read everything.
    child.stdin?.on("error", () => {});
    child.stdin?.end(input ?? "");
  });

function exitCode(error: ExecFileException | null): number {
  if (error === null) return 0;
  if (error.killed) return TIMED_OUT;
  if (error.code === "ENOENT") return NOT_FOUND;
  return typeof error.code === "number" ? error.code : 1;
}

function detach([command = "", ...args]: string[]): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => resolve(1));
    child.on("exit", (code) => resolve(code ?? 1));
    child.unref();
  });
}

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
