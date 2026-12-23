import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadBrand } from "../../../branding/brand.mjs";

const siteDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(siteDir, "..", "..");
const build = path.join(siteDir, "build.mjs");
const brand = loadBrand();

const read = (folder, name) => fs.readFileSync(path.join(folder, name), "utf8");

test("the pages are built from the brand file", () => {
  const out = fs.mkdtempSync(path.join(tmpdir(), "site-build-"));
  try {
    const built = spawnSync(process.execPath, [build, "--out", out], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    for (const name of [
      "index.html",
      "privacy.html",
      "support.html",
      "404.html",
      "style.css",
      "_headers",
    ]) {
      assert.ok(fs.existsSync(path.join(out, name)), `${name} is missing`);
    }
    const privacy = read(out, "privacy.html");
    assert.ok(privacy.includes(`<title>${brand.appName} Privacy Policy</title>`));
    for (const heading of [
      "Summary",
      "What stays on your phone",
      "What goes to your Mac",
      "What the relay keeps",
      "Notifications",
      "Service providers",
      "Children",
      "Changes",
      "Contact",
    ]) {
      assert.ok(privacy.includes(`<h2>${heading}</h2>`), `privacy has no heading ${heading}`);
    }
    for (const text of ["App Attest", "end-to-end encrypted", "no analytics", brand.supportEmail]) {
      assert.ok(privacy.includes(text), `privacy does not name ${text}`);
    }
    const support = read(out, "support.html");
    assert.ok(support.includes(`<title>${brand.appName} Support</title>`));
    for (const heading of [
      "Pair your phone",
      "Try the demo",
      "If something does not work",
      "Remove a phone",
      "Contact",
    ]) {
      assert.ok(support.includes(`<h2>${heading}</h2>`), `support has no heading ${heading}`);
    }
    assert.ok(support.includes(brand.supportEmail));
    assert.ok(support.includes('href="/privacy"'));
    const index = read(out, "index.html");
    for (const link of [brand.appStoreUrl, "/support", "/privacy"]) {
      assert.ok(index.includes(`href="${link}"`), `index does not link ${link}`);
    }
    const allowed = new Set([brand.appStoreUrl, brand.privacyUrl, brand.supportUrl]);
    for (const name of fs.readdirSync(out)) {
      const text = read(out, name);
      assert.ok(!text.includes("{{"), `${name} has a placeholder`);
      assert.ok(!new RegExp("pi" + "-gui", "i").test(text), `${name} names the upstream product`);
      assert.ok(!text.includes("<script"), `${name} has a script`);
      for (const url of text.match(/https?:\/\/[^\s"'<>)]+/g) ?? []) {
        if (name === "_headers") continue;
        assert.ok(allowed.has(url), `${name} holds the URL ${url}`);
      }
    }

    const pages = path.join(out, "pages-copy");
    fs.cpSync(path.join(siteDir, "pages"), pages, { recursive: true });
    fs.appendFileSync(path.join(pages, "support.html"), "<p>{{unknown}}</p>");
    const refused = spawnSync(
      process.execPath,
      [build, "--out", path.join(out, "refused"), "--pages", pages],
      { encoding: "utf8" },
    );
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /\{\{unknown\}\}/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const wranglerBin = [
  path.join(siteDir, "node_modules", ".bin", "wrangler"),
  path.join(repoRoot, "node_modules", ".bin", "wrangler"),
].find((candidate) => fs.existsSync(candidate));

async function startWrangler() {
  const port = await freePort();
  const temp = fs.mkdtempSync(path.join(tmpdir(), "site-dev-"));
  const child = spawn(
    wranglerBin,
    ["dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", path.join(temp, "state")],
    {
      cwd: siteDir,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    },
  );
  let output = "";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`wrangler dev not ready in 60 s:\n${output}`)),
      60_000,
    );
    const onData = (chunk) => {
      output += chunk;
      if (output.includes("Ready on")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("exit", (code) => reject(new Error(`wrangler dev exited with ${code}:\n${output}`)));
  });
  const stop = async () => {
    child.removeAllListeners("exit");
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      // already gone
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // already gone
    }
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  };
  return { url: `http://127.0.0.1:${port}`, stop };
}

test("the local Workers runtime serves the pages with their headers", async () => {
  const built = spawnSync(process.execPath, [build], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
  const target = path.join(repoRoot, "target", "site");
  const config = JSON.parse(
    fs.readFileSync(path.join(siteDir, "wrangler.jsonc"), "utf8").replace(/,(\s*[}\]])/g, "$1"),
  );
  assert.equal(config.name, "apps-site");
  assert.deepEqual(config.routes, [{ pattern: "apps.kirsteins.me", custom_domain: true }]);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.ok(!("main" in config));
  assert.equal(config.assets.html_handling, "auto-trailing-slash");
  assert.equal(config.assets.not_found_handling, "404-page");

  const server = await startWrangler();
  try {
    const expectHeaders = (response) => {
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.ok(response.headers.get("content-security-policy")?.startsWith("default-src 'none'"));
    };
    for (const [route, file] of [
      ["/privacy", "privacy.html"],
      ["/support", "support.html"],
    ]) {
      const response = await fetch(`${server.url}${route}`);
      assert.equal(response.status, 200, route);
      assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
      assert.equal(await response.text(), read(target, file));
      expectHeaders(response);
    }
    const index = await fetch(`${server.url}/`);
    assert.equal(index.status, 200);
    assert.equal(await index.text(), read(target, "index.html"));
    const missing = await fetch(`${server.url}/missing`);
    assert.equal(missing.status, 404);
    assert.equal(await missing.text(), read(target, "404.html"));
  } finally {
    await server.stop();
  }
});

test("the readme records the deploy", () => {
  const readme = fs.readFileSync(path.join(siteDir, "README.md"), "utf8");
  const start = readme.indexOf("\n## Deployed run");
  assert.notEqual(start, -1, "README.md has no '## Deployed run' section");
  const rest = readme.slice(start + 1);
  const next = rest.slice(3).search(/\n## /);
  const section = next === -1 ? rest : rest.slice(0, next + 3);
  assert.match(section, /\d{4}-\d{2}-\d{2}/);
  for (const text of ["Cloudflare MCP tools", "apps.kirsteins.me"])
    assert.ok(section.includes(text), `the section does not name ${text}`);
  const out = fs.mkdtempSync(path.join(tmpdir(), "site-readme-"));
  try {
    const built = spawnSync(process.execPath, [build, "--out", out], { encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr);
    for (const name of fs.readdirSync(out)) {
      const sha = crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(out, name)))
        .digest("hex");
      assert.ok(section.includes(sha), `the section has no SHA-256 for ${name} (${sha})`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
