import { randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { CliError, type Context } from "./context.ts";

export const halaDir = (ctx: Context, ...path: string[]) => join(ctx.home, ".hala", ...path);

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

export async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

/** A JSON object somebody else may have written; `{}` when there is no file. */
export async function readJsonObject(ctx: Context, path: string): Promise<Record<string, unknown>> {
  const text = await readText(path);
  if (text === null || text.trim() === "") return {};
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (isObject(value)) return value;
  } catch {}
  throw new CliError(ctx.t("jsonInvalid", { path }));
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Whole or not at all. Keeps the mode of the file, and a link stays a link. */
export async function writeFileAtomic(path: string, text: string, mode?: number): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const target = await realpath(path).catch(() => path);
  const finalMode = mode ?? (await stat(target).then((s) => s.mode & 0o777).catch(() => 0o644));
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    // Created with the mode, so it is never open to others, not even for a moment.
    await writeFile(temporary, text, { mode: finalMode, flag: "wx" });
    await chmod(temporary, finalMode);
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** One process at a time. A lock older than `staleMs` was left by one that died. */
export async function withLock<T>(ctx: Context, name: string, staleMs: number, work: () => Promise<T>): Promise<T> {
  const path = halaDir(ctx, `${name}.lock`);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      await (await open(path, "wx")).close();
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const age = await stat(path).then((s) => Date.now() - s.mtimeMs).catch(() => 0);
    if (age > staleMs) await rm(path, { force: true });
    else if (Date.now() > deadline) throw new CliError(ctx.t("busy"));
    else await new Promise((resolve) => setTimeout(resolve, 50));
  }
  try {
    return await work();
  } finally {
    await rm(path, { force: true });
  }
}
