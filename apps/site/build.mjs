#!/usr/bin/env node
// Builds the site: fills the placeholders of pages/ from the brand file into an output folder.
// Usage: build.mjs [--brand <file>] [--out <dir>] [--pages <dir>]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadBrand } from "../../branding/brand.mjs";

const siteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(siteDir, "..", "..");
const fields = ["appName", "publisher", "supportEmail", "privacyUrl", "supportUrl", "appStoreUrl"];

const escapeHtml = (value) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export function buildSite({ brandFile, out, pages = path.join(siteDir, "pages") }) {
  const brand = loadBrand(brandFile);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const name of fs.readdirSync(pages)) {
    const source = fs.readFileSync(path.join(pages, name), "utf8");
    if (!name.endsWith(".html")) {
      fs.writeFileSync(path.join(out, name), source);
      continue;
    }
    const filled = source.replace(/\{\{([A-Za-z0-9_]+)\}\}/g, (_, field) => {
      if (!fields.includes(field)) throw new Error(`${name}: unknown placeholder {{${field}}}`);
      return escapeHtml(brand[field]);
    });
    if (filled.includes("{{")) throw new Error(`${name}: a placeholder is left`);
    fs.writeFileSync(path.join(out, name), filled);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const option = (name, fallback) => {
    const at = argv.indexOf(name);
    return at >= 0 ? path.resolve(argv[at + 1]) : fallback;
  };
  try {
    buildSite({
      brandFile: option("--brand", undefined),
      out: option("--out", path.join(repoRoot, "target", "site")),
      pages: option("--pages", path.join(siteDir, "pages")),
    });
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
