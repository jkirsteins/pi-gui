#!/usr/bin/env node
// Fails unless the privacy and support URLs of the brand file serve the pages this repository builds.
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadBrand } from "../../../branding/brand.mjs";
import { buildSite } from "../build.mjs";

const brand = loadBrand();
const out = fs.mkdtempSync(path.join(tmpdir(), "site-live-"));
const problems = [];
try {
  buildSite({ out });
  for (const [url, file] of [
    [brand.privacyUrl, "privacy.html"],
    [brand.supportUrl, "support.html"],
  ]) {
    let response;
    try {
      response = await fetch(url, { redirect: "manual" });
    } catch (error) {
      problems.push(`${url}: ${error.message}`);
      continue;
    }
    if (response.status !== 200) problems.push(`${url}: status ${response.status}, expected 200`);
    if (!(response.headers.get("content-type") ?? "").startsWith("text/html"))
      problems.push(
        `${url}: content-type is ${response.headers.get("content-type")}, expected text/html`,
      );
    if (response.headers.get("x-content-type-options") !== "nosniff")
      problems.push(`${url}: the header X-Content-Type-Options: nosniff is missing`);
    const body = Buffer.from(await response.arrayBuffer());
    if (!body.equals(fs.readFileSync(path.join(out, file))))
      problems.push(`${url}: the body differs from the built ${file}`);
  }
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.exit(1);
}
process.stdout.write(`ok: ${brand.privacyUrl} and ${brand.supportUrl} serve the built pages\n`);
