import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";

import { readSkill } from "../src/publish.ts";
import { releaseBase } from "./release-base.ts";

const plugin = fileURLToPath(new URL("../../../plugins/hala", import.meta.url));

describe("the release of the base plugin (AC-14.1)", () => {
  const zip = Buffer.from("zip");

  it("sends the version of the tag, the zip and its sha256 with the service token", async () => {
    let sent: { url: string; init: RequestInit } | undefined;
    const send = async (url: string, init: RequestInit) => {
      sent = { url, init };
      return Response.json({});
    };
    await releaseBase("0.2.0", zip, "service-token", send as typeof fetch);
    expect(sent?.url).toBe("https://library.halagames.com/plugins/base/releases");
    expect(sent?.init).toMatchObject({ method: "POST", headers: { authorization: "Bearer service-token" } });
    const form = sent?.init.body as FormData;
    expect(form.get("version")).toBe("0.2.0");
    expect(form.get("sha256")).toBe(createHash("sha256").update(zip).digest("hex"));
    expect(await (form.get("file") as File).text()).toBe("zip");
  });

  it("fails when the Library refuses it", async () => {
    const send = async () => Response.json({ code: "validation_failed" }, { status: 400 });
    await expect(releaseBase("0.2.0", zip, "t", send as typeof fetch)).rejects.toThrow("400");
  });
});

describe("the install.sh of a release", () => {
  const workflow = readFileSync(new URL("../../../.github/workflows/release.yml", import.meta.url), "utf8");
  const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const pathsIn = (command: string) =>
    workflow.split("\n").find((line) => line.includes(command))?.match(/\S*install\.sh/g);

  function checkout(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "hala-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, "dist"));
    for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
    return root;
  }

  it("goes to the Library as one file, the same as the one in the GitHub release", async () => {
    const [attached = ""] = pathsIn("gh release create") ?? [];
    expect(pathsIn("release-base.ts")).toEqual([attached]);
    const root = checkout({ [attached]: "#!/bin/sh\r\necho 'xin chào'\n" });
    let form = new FormData();
    const send = async (_url: string, init: RequestInit) => {
      // What the Library gets, after the encoding of multipart.
      form = await new Response(init.body).formData();
      return Response.json({});
    };
    await releaseBase("0.2.0", Buffer.from("zip"), "t", send as typeof fetch, readFileSync(join(root, attached)));
    const parts = form.getAll("install_sh") as File[];
    expect(parts.map(({ name }) => name)).toEqual(["install.sh"]);
    expect(sha256(await (parts[0] as File).bytes())).toBe(sha256(readFileSync(join(root, attached))));
  });

  it("stops the release when it is missing", () => {
    const script = fileURLToPath(new URL("./release-base.ts", import.meta.url));
    const { status, stderr } = spawnSync("bun", [script, "0.2.0", "dist/hala.zip", "dist/install.sh"], {
      cwd: checkout({ "dist/hala.zip": "zip" }),
      encoding: "utf8",
      // A dead proxy: whatever breaks, this test sends nothing to the Library.
      env: { ...process.env, LIBRARY_RELEASE_TOKEN: "t", HTTPS_PROXY: "http://127.0.0.1:9" },
    });
    expect(status).toBe(1);
    expect(stderr).toMatch(/ENOENT.*dist\/install\.sh/);
  });
});

describe("the skills of the base plugin", () => {
  const skills = readdirSync(join(plugin, "skills"));

  it("are the four of PRD F12", () => {
    expect(skills.toSorted()).toEqual(["hala-knowledge", "hala-my-contributions", "hala-publish", "hala-run", "hala-skill-writer"]);
  });

  it.each(skills)("%s follows BR-06 and calls nothing outside halagames.com", async (name) => {
    const { files, findings } = await readSkill(join(plugin, "skills", name));
    expect(findings).toEqual([]);
    const text = files.map(({ bytes }) => bytes.toString("utf8")).join("\n");
    expect(text).toContain(`name: ${name}\n`);
    for (const [, host] of text.matchAll(/https?:\/\/([^/\s"'`)]+)/g)) expect(host).toMatch(/(^|\.)halagames\.com$/);
  });

  it("hala-publish sends by upload link, and asks for a login only as a fallback", () => {
    const text = readFileSync(join(plugin, "skills", "hala-publish", "SKILL.md"), "utf8");
    const [main = "", fallback = ""] = text.split("### Đường dự phòng");
    expect(main).toContain("library_create_upload");
    expect(main).toContain("--data-binary");
    expect(main).not.toContain("hala login");
    expect(fallback).toContain("hala login");
  });

  it("hala-publish zips without .git and .DS_Store on a machine that has no zip", () => {
    const text = readFileSync(join(plugin, "skills", "hala-publish", "SKILL.md"), "utf8");
    const script = /python3 -c '([^']+)'/.exec(text)?.[1] ?? "";
    const root = mkdtempSync(join(tmpdir(), "hala-"));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const skill = join(root, "my skill");
    for (const folder of ["", "docs/"]) {
      mkdirSync(join(skill, folder, ".git"), { recursive: true });
      for (const file of [".git/config", ".DS_Store", "SKILL.md"]) writeFileSync(join(skill, folder, file), "x");
    }
    const env = { ...process.env, TMPDIR: root };
    const { stdout } = spawnSync("python3", ["-c", script, skill], { encoding: "utf8", env });
    const list = "import sys, zipfile; print(*zipfile.ZipFile(sys.argv[1]).namelist(), sep='\\n')";
    const names = spawnSync("python3", ["-c", list, stdout.trim()], { encoding: "utf8" }).stdout.trim().split("\n");
    expect(names.filter((name) => !name.endsWith("/")).toSorted()).toEqual(["SKILL.md", "docs/SKILL.md"]);
  });

  it("come with the MCP server of Halagames", () => {
    const { mcpServers } = JSON.parse(readFileSync(join(plugin, ".mcp.json"), "utf8"));
    expect(mcpServers).toEqual({ halagames: { type: "http", url: "https://mcp.halagames.com/mcp" } });
  });
});
