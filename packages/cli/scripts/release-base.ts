// Gives the base plugin to everybody (UC-14): bun scripts/release-base.ts <version>
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { LIBRARY_URL } from "../src/context.ts";

export async function releaseBase(version: string, zip: Buffer, token: string, send = fetch): Promise<void> {
  const form = new FormData();
  form.append("version", version);
  form.append("sha256", createHash("sha256").update(zip).digest("hex"));
  form.append("file", new Blob([new Uint8Array(zip)], { type: "application/zip" }), "hala.zip");
  const response = await send(`${LIBRARY_URL}/plugins/base/releases`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
    redirect: "error",
  });
  if (response.status !== 200) throw new Error(`the Library answered ${response.status}: ${await response.text()}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version] = process.argv.slice(2);
  const token = process.env.LIBRARY_RELEASE_TOKEN;
  if (!version || !token) throw new Error("a version and LIBRARY_RELEASE_TOKEN are required");
  await releaseBase(version, readFileSync(new URL("../../../dist/hala.zip", import.meta.url)), token);
  console.log(`released hala ${version}`);
}
