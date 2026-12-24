import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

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

describe("the skills of the base plugin", () => {
  const skills = readdirSync(join(plugin, "skills"));

  it("are the four of PRD F12", () => {
    expect(skills.toSorted()).toEqual(["hala-knowledge", "hala-my-contributions", "hala-publish", "hala-skill-writer"]);
  });

  it.each(skills)("%s follows BR-06 and calls nothing outside halagames.com", async (name) => {
    const { files, findings } = await readSkill(join(plugin, "skills", name));
    expect(findings).toEqual([]);
    const text = files.map(({ bytes }) => bytes.toString("utf8")).join("\n");
    expect(text).toContain(`name: ${name}\n`);
    for (const [, host] of text.matchAll(/https?:\/\/([^/\s"'`)]+)/g)) expect(host).toMatch(/(^|\.)halagames\.com$/);
  });

  it("come with the MCP server of Halagames", () => {
    const { mcpServers } = JSON.parse(readFileSync(join(plugin, ".mcp.json"), "utf8"));
    expect(mcpServers).toEqual({ halagames: { type: "http", url: "https://mcp.halagames.com/mcp" } });
  });
});
