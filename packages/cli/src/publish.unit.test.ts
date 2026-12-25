import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { fromBufferPromise } from "yauzl";

import { API, logIn, type Machine, machine } from "./context.fixture.ts";

const PROPOSALS = `POST ${API}/proposals`;
const SKILL_MD = "---\nname: demo-skill\ndescription: Shows how a skill gets to the Library.\n---\n\nHello\n";

function skill(m: Machine, files: Record<string, string> = {}): string {
  const folder = join(m.home, "demo");
  for (const [path, text] of Object.entries({ "SKILL.md": SKILL_MD, ...files })) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

const PLACE = ["--space", "dev", "--clearance", "1"];
const accepted = { id: "p-1", status: "in_review", check_report: { findings: [], has_code: false, duration_ms: 1 } };

describe("hala publish", () => {
  it("sends the zip and where it goes", async () => {
    const m = machine();
    await logIn(m.ctx);
    let meta: unknown;
    const paths: string[] = [];
    m.routes[PROPOSALS] = async ({ init }) => {
      const form = init.body as FormData;
      expect([...form.keys()]).toEqual(["meta", "file"]);
      meta = JSON.parse(form.get("meta") as string);
      const archive = await fromBufferPromise(Buffer.from(await (form.get("file") as File).arrayBuffer()));
      for await (const { fileName } of archive.eachEntry()) paths.push(fileName);
      return Response.json(accepted, { status: 201 });
    };
    const folder = skill(m, { "docs/a.md": "a", ".git/config": "x", ".DS_Store": "x" });
    expect(await m.hala("publish", folder, ...PLACE, "--note", "first")).toBe(0);
    expect(meta).toEqual({ space: "dev", clearance: 1, note: "first", submit: true });
    expect(paths).toEqual(["SKILL.md", "docs/a.md"]);
    expect(m.out).toEqual(["Sent. Status: in_review\nhttps://hub.halagames.com/library/my#p-1"]);
  });

  it("proposes a change with the space and the clearance of the skill", async () => {
    const m = machine();
    await logIn(m.ctx);
    let meta: unknown;
    m.routes[PROPOSALS] = ({ init }) => {
      meta = JSON.parse((init.body as FormData).get("meta") as string);
      return Response.json(accepted, { status: 201 });
    };
    expect(await m.hala("publish", skill(m), "--item", "demo-skill")).toBe(0);
    expect(meta).toEqual({ item: "demo-skill", submit: true });
  });

  it.each<[string, Record<string, string>, string]>([
    ["no SKILL.md frontmatter", { "SKILL.md": "Hello" }, "SKILL.md:1: the frontmatter is missing"],
    ["a wrong name", { "SKILL.md": SKILL_MD.replace("demo-skill", "Demo Skill") }, "`name` must match"],
    ["a short description", { "SKILL.md": SKILL_MD.replace(/description: .*/, "description: Short") }, "it has 5"],
    ["a hidden file", { ".env": "A=1" }, ".env: hidden files are not allowed"],
    ["a secret", { "docs/a.md": "one\nkey: sk-live-0000\n" }, "docs/a.md:2: looks like a secret (api_key)"],
    ["an email", { "docs/a.md": "one\nmail someone@example.com\n" }, "docs/a.md:2: looks like personal data (email)"],
    ["a phone number", { "docs/a.md": "0912 345 678" }, "looks like personal data (phone)"],
    ["a citizen ID", { "docs/a.md": "id-001099000001" }, "looks like personal data (citizen_id)"],
    ["a card number", { "docs/a.md": "4111 1111 1111 1111" }, "looks like personal data (card)"],
    ["over 5 MB", { "big.txt": "x".repeat(5 * 1024 * 1024 + 1) }, "the folder is over 5 MB"],
    [
      "over 200 files",
      Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`f/${i}.md`, "x"])),
      "the folder has over 200 files",
    ],
  ])("sends nothing with %s", async (_, files, message) => {
    const m = machine();
    await logIn(m.ctx);
    expect(await m.hala("publish", skill(m, files), ...PLACE)).toBe(1);
    expect(m.err.join("\n")).toContain(message);
    expect(m.err.join("\n")).not.toContain("sk-live-0000");
    expect(m.requests).toEqual([]);
  });

  it("checks a skill without a login", async () => {
    const m = machine();
    const harmless = "a@halagames.com logo@2x.png 4f0c0000-0000-4000-8000-000000000001 4111111111111112 202612231030";
    expect(await m.hala("check", skill(m, { "a.md": harmless }))).toBe(0);
    expect(m.out).toEqual(["Nothing here would block the proposal (2 files)."]);
    expect(await m.hala("check", skill(m, { "b.md": "0912345678" }))).toBe(1);
    expect(m.err).toEqual(["Fix these before you publish:\n  b.md:1: looks like personal data (phone)"]);
    expect(m.requests).toEqual([]);
  });

  it("does not follow a symbolic link", async () => {
    const m = machine();
    await logIn(m.ctx);
    const folder = skill(m);
    symlinkSync("/etc/hosts", join(folder, "hosts"));
    expect(await m.hala("publish", folder, ...PLACE)).toBe(1);
    expect(m.err.join()).toContain("hosts: symbolic links are not allowed");
  });

  it.each([
    [[], "--space <space> --clearance <1|2|3>"],
    [["--space", "dev", "--clearance", "4"], "--clearance is 1, 2 or 3."],
  ])("needs a place: %j", async (options, message) => {
    const m = machine();
    expect(await m.hala("publish", skill(m), ...options)).toBe(1);
    expect(m.err.join()).toContain(message);
  });

  it("shows why the Library blocked it", async () => {
    const m = machine();
    await logIn(m.ctx);
    const finding = { code: "personal_data", level: "block", path: "SKILL.md", line: 6, params: {} };
    m.routes[PROPOSALS] = () =>
      Response.json({ ...accepted, status: "blocked", check_report: { findings: [finding] } }, { status: 201 });
    expect(await m.hala("publish", skill(m), ...PLACE)).toBe(1);
    expect(m.out).toEqual(["The Library's checks:", "  [block] SKILL.md:6: personal_data"]);
  });

  it.each([
    [422, { code: "clearance_above_user" }, "The clearance is above yours."],
    [400, { code: "validation_failed", fields: [{ field: "space", code: "invalid" }] }, "validation_failed (space: invalid)"],
    [502, null, "HTTP 502"],
  ])("explains a %i", async (status, body, message) => {
    const m = machine();
    await logIn(m.ctx);
    m.routes[PROPOSALS] = () => Response.json(body, { status });
    expect(await m.hala("publish", skill(m), ...PLACE)).toBe(1);
    expect(m.err.join()).toContain(message);
  });
});
