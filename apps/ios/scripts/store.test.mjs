import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { loadBrand, renderStoreText } from "../../../branding/brand.mjs";
import { screenshotProblems, storeRequest } from "./store.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

function png(width, height, alpha) {
  const channels = alpha ? 4 : 3;
  const row = Buffer.alloc(1 + width * channels, 0x80);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const chunk = (type, data) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// Writes `name` as a JPEG of the given size (through sips) into `folder`.
function jpeg(folder, name, width, height) {
  const source = path.join(folder, `${name}.source.png`);
  fs.writeFileSync(source, png(width, height, false));
  const done = spawnSync(
    "sips",
    ["-s", "format", "jpeg", source, "--out", path.join(folder, name)],
    { encoding: "utf8" },
  );
  assert.equal(done.status, 0, done.stderr);
  fs.rmSync(source);
}

test(
  "a screenshot with a wrong name, size or alpha channel is a problem",
  { skip: process.platform !== "darwin" && "needs sips" },
  () => {
    const temp = fs.mkdtempSync(path.join(tmpdir(), "store-shots-"));
    try {
      const make = (name, files) => {
        const folder = path.join(temp, name);
        fs.mkdirSync(folder);
        for (const [file, width, height] of files) jpeg(folder, file, width, height);
        return folder;
      };
      const phone = ["01-threads.jpg", "02-streaming.jpg", "03-approval.jpg", "04-reply.jpg"];
      const ipad = ["01-approval.jpg", "02-streaming.jpg", "03-reply.jpg"];
      assert.deepEqual(
        screenshotProblems(
          make(
            "ok-61",
            phone.map((name) => [name, 1206, 2622]),
          ),
          "APP_IPHONE_61",
        ),
        [],
      );
      assert.deepEqual(
        screenshotProblems(
          make(
            "ok-ipad",
            ipad.map((name) => [name, 2064, 2752]),
          ),
          "APP_IPAD_PRO_3GEN_129",
        ),
        [],
      );
      const wrongSize = make(
        "wrong-size",
        phone.map((name) => [
          name,
          name === "02-streaming.jpg" ? 1179 : 1320,
          name === "02-streaming.jpg" ? 2556 : 2868,
        ]),
      );
      const sizeProblems = screenshotProblems(wrongSize, "APP_IPHONE_67");
      assert.equal(sizeProblems.length, 1);
      assert.match(sizeProblems[0], /02-streaming\.jpg/);
      assert.match(sizeProblems[0], /1320 x 2868/);

      const alpha = make(
        "alpha",
        phone.slice(1).map((name) => [name, 1320, 2868]),
      );
      fs.writeFileSync(path.join(alpha, "01-threads.jpg"), png(1320, 2868, true));
      const alphaProblems = screenshotProblems(alpha, "APP_IPHONE_67");
      assert.equal(alphaProblems.length, 1);
      assert.match(alphaProblems[0], /01-threads\.jpg.*alpha/);

      const missing = make(
        "missing",
        phone.slice(0, 3).map((name) => [name, 1320, 2868]),
      );
      const missingProblems = screenshotProblems(missing, "APP_IPHONE_67");
      assert.equal(missingProblems.length, 1);
      assert.match(missingProblems[0], /04-reply\.jpg/);

      const extra = make(
        "extra",
        [...phone, "05-extra.jpg"].map((name) => [name, 1320, 2868]),
      );
      const extraProblems = screenshotProblems(extra, "APP_IPHONE_67");
      assert.equal(extraProblems.length, 1);
      assert.match(extraProblems[0], /05-extra\.jpg/);
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  },
);

test("the store script refuses every submission endpoint before any request", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push(`${init.method} ${url}`);
    return { ok: true, status: 200, json: async () => ({ data: [] }) };
  };
  const options = { fetchImpl, token: "test-token" };
  const refused = [
    ["POST", "/v1/reviewSubmissions"],
    ["POST", "/v1/reviewSubmissionItems"],
    ["PATCH", "/v1/reviewSubmissions/x"],
    ["POST", "/v1/appStoreVersionSubmissions"],
    ["POST", "/v1/appStoreVersionReleaseRequests"],
    ["POST", "/v1/appStoreVersionPhasedReleases"],
  ];
  for (const [method, apiPath] of refused) {
    await assert.rejects(storeRequest(method, apiPath, { data: {} }, options), /never submits/);
  }
  assert.deepEqual(seen, []);
  await storeRequest("GET", "/v1/reviewSubmissions?filter[app]=6848133447", undefined, options);
  assert.equal(seen.length, 1);
  assert.match(seen[0], /^GET .*\/v1\/reviewSubmissions\?filter\[app\]=6848133447$/);

  const here = path.dirname(fileURLToPath(import.meta.url));
  const words = [
    "reviewSubmission",
    "appStoreVersionSubmission",
    "appStoreVersionReleaseRequest",
    "appStoreVersionPhasedRelease",
  ];
  for (const file of ["store.mjs", "asc.mjs"]) {
    const lines = fs.readFileSync(path.join(here, file), "utf8").split("\n");
    for (const [index, line] of lines.entries()) {
      for (const word of words) {
        if (!line.includes(word)) continue;
        assert.ok(
          line.includes("|") && /^\s*\/.*\/;$/.test(line),
          `${file}:${index + 1} holds ${word} outside the refusal pattern`,
        );
      }
    }
  }
});

function brandCopy(temp, edit) {
  const brand = JSON.parse(fs.readFileSync(path.join(repoRoot, "branding", "brand.json"), "utf8"));
  edit(brand);
  const file = path.join(temp, `brand-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, JSON.stringify(brand));
  return file;
}

test("the store text fits the App Store limits and names no other product", () => {
  const brand = loadBrand();
  assert.equal(brand.store.primaryCategory, "DEVELOPER_TOOLS");
  assert.equal(brand.store.locale, "en-US");
  const text = renderStoreText(brand);
  for (const [field, value] of Object.entries(text)) {
    assert.ok(typeof value === "string" && value.trim() !== "", `${field} is empty`);
  }
  assert.ok(text.name.length <= 30);
  assert.ok(text.subtitle.length <= 30);
  assert.ok(text.promotionalText.length <= 170);
  assert.ok(text.description.length <= 4000);
  assert.ok(text.reviewNotes.length <= 4000);
  assert.ok(text.keywords.length <= 100);
  for (const word of brand.store.keywords) assert.ok(word !== "" && !word.includes(","), word);
  assert.ok(text.reviewNotes.includes("Try demo"));
  for (const [field, value] of Object.entries(text)) {
    assert.ok(!/pi-gui/i.test(value), `${field} names pi-gui`);
    assert.ok(!/[{}]/.test(value), `${field} has a placeholder left`);
  }
  assert.equal(text.copyright, `2026 ${brand.publisher}`);

  const temp = fs.mkdtempSync(path.join(tmpdir(), "store-brand-"));
  try {
    const long = brandCopy(temp, (b) => {
      b.store.subtitle = "x".repeat(31);
    });
    assert.throws(() => loadBrand(long), /store\.subtitle/);
    const noEmail = brandCopy(temp, (b) => {
      delete b.supportEmail;
    });
    assert.throws(() => loadBrand(noEmail), /supportEmail/);
    const unknown = brandCopy(temp, (b) => {
      b.store.description[0] = "Hello {unknown}";
    });
    assert.throws(() => loadBrand(unknown), /store\.description.*\{unknown\}/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
