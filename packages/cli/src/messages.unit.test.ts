import { describe, expect, it } from "vitest";

import { machine } from "./context.fixture.ts";
import { MESSAGES, readLocale } from "./messages.ts";

const never = async () => {
  throw new Error("not expected");
};

describe("the language of the messages", () => {
  it.each([
    [{ LANG: "vi_VN.UTF-8" }, "vi"],
    [{ LANG: "en_US.UTF-8" }, "en"],
    [{ LANG: "en_US.UTF-8", LC_ALL: "vi_VN" }, "vi"],
    [{ LANG: "fr_FR.UTF-8" }, "en"],
  ])("%j is %s", async (env, locale) => {
    expect(await readLocale(env, "linux", never)).toBe(locale);
  });

  it("is that of macOS when the terminal does not say", async () => {
    const run = async () => ({ code: 0, stdout: "vi_VN\n", stderr: "" });
    expect(await readLocale({ LANG: "C.UTF-8" }, "darwin", run)).toBe("vi");
  });

  it("has the same placeholders in both", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).toSorted();
    for (const [key, text] of Object.entries(MESSAGES.en)) {
      expect(placeholders(MESSAGES.vi[key as keyof typeof MESSAGES.vi]), key).toEqual(placeholders(text));
    }
  });
});

describe("the command line", () => {
  it("prints the usage and exits with 1 for an unknown command", async () => {
    const m = machine({ locale: "vi" });
    for (const args of [[], ["auth"], ["login", "extra"], ["sync", "--unknown"]]) {
      expect(await m.hala(...args)).toBe(1);
    }
    expect(m.err).toHaveLength(4);
    expect(m.err[0]).toContain("cách dùng: hala");
  });
});
