import { isUtf8 } from "node:buffer";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { isMap, parseDocument } from "yaml";

import { authorized } from "./auth.ts";
import { API_URL, CliError, type Context, HUB_URL } from "./context.ts";
import { isObject } from "./files.ts";
import type { MessageKey } from "./messages.ts";
import { PERSONAL_DATA } from "./personal-data.ts";
import { type ZipEntry, zip } from "./zip.ts";

type Finding = { key: MessageKey; path: string | null; line: number | null; params?: Record<string, string | number> };

// BR-06
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 200;
const MAX_FRONTMATTER_BYTES = 16 * 1024;
/** Never part of a skill, and nobody notices they are there. */
const IGNORED = new Set([".git", ".DS_Store"]);

/** BR-08, as the Library has them (`checks/secrets.ts`), which checks again. */
const SECRETS: [kind: string, pattern: RegExp][] = [
  ["api_key", /(?<![A-Za-z0-9])sk-(?:(?:live|proj|ant)-[\w-]{4,}|[\w-]{16,})/g],
  ["api_key", /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}/g],
  ["api_key", /(?<![A-Za-z0-9])ghp_[A-Za-z0-9]{20,}/g],
  ["api_key", /(?<![A-Za-z0-9])AIza[\w-]{35}/g],
  ["api_key", /(?<![A-Za-z0-9])xox[a-z][-.][A-Za-z0-9-]{10,}/g],
  ["private_key", /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/g],
  ["jwt", /[\w-]{10}\.eyJ[\w-]{8,}\.[\w-]{10,}/g],
  ["password", /password=["']?[^\s"'=&]/gi],
];

/** The files of a skill, and what the Library would refuse. */
export async function readSkill(folder: string): Promise<{ files: ZipEntry[]; findings: Finding[] }> {
  const files: ZipEntry[] = [];
  const findings: Finding[] = [];
  const add = (key: MessageKey, path: string | null, line: number | null = null, params?: Finding["params"]) =>
    findings.push({ key, path, line, ...(params && { params }) });

  let total = 0;
  /** False once a limit is passed: the folder may be somebody's home. */
  const walk = async (parent: string): Promise<boolean> => {
    for (const entry of await readdir(join(folder, parent), { withFileTypes: true })) {
      if (IGNORED.has(entry.name)) continue;
      const path = parent === "" ? entry.name : `${parent}/${entry.name}`;
      if (entry.name.startsWith(".") && path !== ".claude-plugin") {
        add("findHidden", path);
        // A hidden file still gets the secret check, a hidden folder does not.
        if (entry.isDirectory()) continue;
      }
      if (entry.isDirectory()) {
        if (!(await walk(path))) return false;
        continue;
      }
      if (!entry.isFile()) {
        add("findSymlink", path);
        continue;
      }
      const { size, mode } = await stat(join(folder, path));
      total += size;
      if (total > MAX_BYTES || files.length === MAX_FILES) {
        add(total > MAX_BYTES ? "findTooLarge" : "findTooMany", null);
        return false;
      }
      const bytes = await readFile(join(folder, path));
      files.push({ path, bytes, executable: (mode & 0o111) !== 0 });
      const text = bytes.toString("utf8");
      for (const [kind, pattern] of SECRETS) {
        for (const { index } of text.matchAll(pattern)) {
          add("findSecret", path, text.slice(0, index).split("\n").length, { kind });
        }
      }
      for (const [kind, pattern, isPersonal] of PERSONAL_DATA) {
        for (const match of text.matchAll(pattern)) {
          if (isPersonal && !isPersonal(match)) continue;
          add("findPersonal", path, text.slice(0, match.index).split("\n").length, { kind });
        }
      }
    }
    return true;
  };

  if (await walk("")) {
    const skill = files.find(({ path }) => path === "SKILL.md");
    if (skill) checkFrontmatter(skill.bytes, add);
    else add("findSkillMissing", null);
  }
  return { files, findings };
}

function checkFrontmatter(
  bytes: Buffer,
  add: (key: MessageKey, path: string, line: number | null, params?: Finding["params"]) => void,
): void {
  const source = /^\uFEFF?---[^\S\n]*\n([\s\S]*?)\n---[^\S\n]*(?:\n|$)/.exec(bytes.toString("utf8"))?.[1];
  const document =
    source !== undefined && isUtf8(bytes) && Buffer.byteLength(source) <= MAX_FRONTMATTER_BYTES
      ? parseDocument(source)
      : null;
  if (!document || document.errors.length > 0 || !isMap(document.contents)) {
    add("findFrontmatter", "SKILL.md", 1);
    return;
  }
  const name = document.get("name");
  if (typeof name !== "string" || !/^[a-z][a-z0-9-]{1,63}$/.test(name)) add("findName", "SKILL.md", null);
  const description = document.get("description");
  const length = typeof description === "string" ? [...description.trim()].length : 0;
  if (length < 20 || length > 1024) add("findDescription", "SKILL.md", null, { length });
}

export type PublishOptions = { space?: string; clearance?: string; item?: string; note?: string };

async function requireFolder(ctx: Context, folder: string): Promise<void> {
  if (!(await stat(folder).catch(() => null))?.isDirectory()) {
    throw new CliError(ctx.t("publishFolder", { path: folder }));
  }
}

async function readCleanSkill(ctx: Context, folder: string, title: MessageKey): Promise<ZipEntry[]> {
  const { files, findings } = await readSkill(folder);
  if (findings.length === 0) return files;
  const lines = findings.map(({ path, line, key, params }) => `  ${where(path, line)}${ctx.t(key, params)}`);
  throw new CliError([ctx.t(title), ...lines].join("\n"));
}

/** The checks of `publish`, without a login and without sending anything. */
export async function check(ctx: Context, folder: string): Promise<void> {
  await requireFolder(ctx, folder);
  const files = await readCleanSkill(ctx, folder, "checkFailed");
  ctx.out(ctx.t("checkPassed", { count: files.length }));
}

/** `POST /library/proposals`, for a skill too large for the MCP tools (E-05.1). */
export async function publish(ctx: Context, folder: string, options: PublishOptions): Promise<void> {
  const { space, item, note } = options;
  await requireFolder(ctx, folder);
  if (!item && !(space && options.clearance)) throw new CliError(ctx.t("publishSpace"));
  if (options.clearance && !/^[123]$/.test(options.clearance)) throw new CliError(ctx.t("publishClearance"));
  const clearance = options.clearance ? Number(options.clearance) : undefined;

  const files = await readCleanSkill(ctx, folder, "publishBlocked");

  const form = new FormData();
  form.append("meta", JSON.stringify({ space, clearance, item, note, submit: true }));
  const file = new Blob([new Uint8Array(await zip(files))], { type: "application/zip" });
  form.append("file", file, `${basename(folder)}.zip`);
  const response = await authorized(ctx, `${API_URL}/proposals`, { method: "POST", body: form });
  const body: unknown = await response.json().catch(() => null);
  if (response.status !== 201 || !isObject(body)) throw refusal(ctx, response.status, body);

  const report = isObject(body.check_report) ? body.check_report.findings : null;
  if (Array.isArray(report) && report.length > 0) {
    ctx.out(ctx.t("publishFindings"));
    for (const { level, code, path, line } of report) ctx.out(`  [${level}] ${where(path, line)}${code}`);
  }
  const sent = ctx.t("publishSent", { status: String(body.status), link: `${HUB_URL}/library/my#${body.id}` });
  if (body.status === "blocked") throw new CliError(sent);
  ctx.out(sent);
}

const where = (path: string | null, line: number | null) => (path === null ? "" : `${path}${line ? `:${line}` : ""}: `);

function refusal(ctx: Context, status: number, body: unknown): CliError {
  const code = isObject(body) && typeof body.code === "string" ? body.code : `HTTP ${status}`;
  switch (code) {
    case "clearance_above_user":
    case "proposal_open":
    case "proposal_stale":
    case "space_archived":
    case "payload_too_large":
    case "not_found":
    case "forbidden":
      return new CliError(ctx.t(`api_${code}`));
  }
  const fields = isObject(body) && Array.isArray(body.fields) ? body.fields : [];
  const list = fields.map((problem) => `${problem.field}: ${problem.code}`).join(", ");
  return new CliError(ctx.t("api_other", { code, fields: list && ` (${list})` }));
}
