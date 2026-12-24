#!/usr/bin/env bun
import pkg from "../package.json" with { type: "json" };
import { systemContext } from "./context.ts";
import { main } from "./main.ts";

/** Set by `scripts/build.ts`, from the tag. */
declare const HALA_VERSION: string | undefined;
const version = typeof HALA_VERSION === "string" ? HALA_VERSION : pkg.version;

const exitCode = await main(process.argv.slice(2), await systemContext(), version);
// Without waiting for a keychain or a refresh that `auth header` gave up on, but
// with everything written.
process.stdout.write("", () => process.stderr.write("", () => process.exit(exitCode)));
