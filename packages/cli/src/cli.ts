#!/usr/bin/env bun
import pkg from "../package.json" with { type: "json" };

const [arg] = process.argv.slice(2);

if (arg === "--version" || arg === "-v") {
  console.log(pkg.version);
} else {
  console.error("usage: hala --version");
  process.exitCode = 1;
}
