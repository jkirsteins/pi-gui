import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { loadBrand, renderStoreText } from "../../../branding/brand.mjs";
import { planUpload, screenshotProblems, statusProblems, storeRequest } from "./store.mjs";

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

const territories = ["USA", "DEU", "FRA", "CHN"];
const contact = {
  firstName: "Fixture",
  lastName: "Person",
  phone: "+1 555 0100",
  email: "fix@example.test",
};
const displayTypes = {
  APP_IPHONE_67: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  APP_IPHONE_61: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  APP_IPAD_PRO_3GEN_129: ["01-approval", "02-streaming", "03-reply"],
};
const localShots = Object.fromEntries(
  Object.entries(displayTypes).map(([type, names]) => [
    type,
    names.map((name) => ({
      fileName: `${name}.jpg`,
      checksum: `md5-${type}-${name}`,
      file: `/x/${type}/${name}.jpg`,
    })),
  ]),
);

// The state as the spike read it: every listing field empty, an iOS and a macOS version.
function emptyState() {
  return {
    app: { id: "6848133447", contentRightsDeclaration: null },
    appInfo: { id: "info-1", primaryCategory: null },
    appInfoLocalization: { id: "info-loc", name: null, subtitle: null, privacyPolicyUrl: null },
    ageRating: {
      id: "info-1",
      advertising: null,
      gambling: null,
      contests: null,
      ageRatingOverride: null,
      ageRatingOverrideV2: null,
      koreaAgeRatingOverride: null,
    },
    version: {
      id: "ios-version",
      versionString: "1.0",
      appStoreState: "PREPARE_FOR_SUBMISSION",
      copyright: null,
      releaseType: "AFTER_APPROVAL",
    },
    macVersion: { id: "mac-version", localizationId: "mac-loc" },
    versionLocalization: {
      id: "ios-loc",
      description: null,
      keywords: null,
      promotionalText: null,
      supportUrl: null,
    },
    reviewDetail: null,
    price: { free: false, freePointId: "free-point" },
    territories,
    availability: null,
    screenshotSets: {},
    build: {
      attached: null,
      candidate: { id: "build-70", version: "70", buildAudienceType: "APP_STORE_ELIGIBLE" },
    },
    submissions: [],
  };
}

// The state after the upload: it holds exactly what the brand file and the fixed values say.
function matchingState(brand) {
  const text = renderStoreText(brand);
  const state = emptyState();
  Object.assign(state.app, { contentRightsDeclaration: "DOES_NOT_USE_THIRD_PARTY_CONTENT" });
  state.appInfo.primaryCategory = "DEVELOPER_TOOLS";
  Object.assign(state.appInfoLocalization, {
    name: text.name,
    subtitle: text.subtitle,
    privacyPolicyUrl: brand.privacyUrl,
  });
  const none = {};
  for (const key of [
    "alcoholTobaccoOrDrugUseOrReferences",
    "contests",
    "gamblingSimulated",
    "gunsOrOtherWeapons",
    "medicalOrTreatmentInformation",
    "profanityOrCrudeHumor",
    "sexualContentGraphicAndNudity",
    "sexualContentOrNudity",
    "horrorOrFearThemes",
    "matureOrSuggestiveThemes",
    "violenceCartoonOrFantasy",
    "violenceRealisticProlongedGraphicOrSadistic",
    "violenceRealistic",
    "ageRatingOverride",
    "ageRatingOverrideV2",
    "koreaAgeRatingOverride",
  ])
    none[key] = "NONE";
  for (const key of [
    "advertising",
    "gambling",
    "healthOrWellnessTopics",
    "lootBox",
    "messagingAndChat",
    "parentalControls",
    "ageAssurance",
    "socialMedia",
    "unrestrictedWebAccess",
    "userGeneratedContent",
  ])
    none[key] = false;
  state.ageRating = { id: "info-1", kidsAgeBand: null, ...none };
  Object.assign(state.version, { copyright: text.copyright, releaseType: "MANUAL" });
  Object.assign(state.versionLocalization, {
    description: text.description,
    keywords: text.keywords,
    promotionalText: text.promotionalText,
    supportUrl: brand.supportUrl,
  });
  state.reviewDetail = {
    id: "review-1",
    notes: text.reviewNotes,
    demoAccountRequired: false,
    contactFirstName: contact.firstName,
    contactLastName: contact.lastName,
    contactPhone: contact.phone,
    contactEmail: contact.email,
  };
  state.price = { free: true, freePointId: "free-point" };
  state.availability = {
    id: "avail",
    availableInNewTerritories: true,
    territories: Object.fromEntries(
      territories.map((code) => [
        code,
        {
          available: code !== "CHN",
          contentStatuses: code === "CHN" ? ["CANNOT_SELL_NOT_AVAILABLE"] : ["AVAILABLE"],
        },
      ]),
    ),
  };
  state.screenshotSets = Object.fromEntries(
    Object.entries(localShots).map(([type, shots]) => [
      type,
      {
        id: `set-${type}`,
        screenshots: shots.map((shot) => ({
          id: `shot-${shot.fileName}`,
          fileName: shot.fileName,
          checksum: shot.checksum,
          state: "COMPLETE",
        })),
      },
    ]),
  );
  state.build.attached = { ...state.build.candidate };
  return state;
}

test("the upload plan sets every listing field from the brand file and only on the iOS version", () => {
  const brand = loadBrand();
  const text = renderStoreText(brand);
  const plan = planUpload(brand, emptyState(), contact, localShots);
  const request = (method, apiPath) =>
    plan.find((step) => step.method === method && step.path === apiPath);
  const attributes = (step) => step.body.data.attributes;
  assert.deepEqual(attributes(request("PATCH", "/v1/appInfoLocalizations/info-loc")), {
    name: text.name,
    subtitle: text.subtitle,
    privacyPolicyUrl: brand.privacyUrl,
  });
  assert.deepEqual(attributes(request("PATCH", "/v1/appStoreVersionLocalizations/ios-loc")), {
    description: text.description,
    keywords: text.keywords,
    promotionalText: text.promotionalText,
    supportUrl: brand.supportUrl,
  });
  assert.deepEqual(attributes(request("PATCH", "/v1/appStoreVersions/ios-version")), {
    copyright: text.copyright,
    releaseType: "MANUAL",
  });
  assert.equal(
    request("PATCH", "/v1/appInfos/info-1").body.data.relationships.primaryCategory.data.id,
    "DEVELOPER_TOOLS",
  );
  assert.equal(
    attributes(request("PATCH", "/v1/apps/6848133447")).contentRightsDeclaration,
    "DOES_NOT_USE_THIRD_PARTY_CONTENT",
  );
  const age = attributes(request("PATCH", "/v1/ageRatingDeclarations/info-1"));
  assert.ok(Object.keys(age).length >= 20);
  for (const [key, value] of Object.entries(age)) {
    assert.ok(
      value === false || value === "NONE" || (key === "kidsAgeBand" && value === null),
      `${key}=${value}`,
    );
  }
  assert.equal(age.ageRatingOverride, "NONE");
  assert.equal(age.ageRatingOverrideV2, "NONE");
  assert.equal(age.koreaAgeRatingOverride, "NONE");
  const price = request("POST", "/v1/appPriceSchedules").body;
  assert.equal(price.data.relationships.baseTerritory.data.id, "USA");
  assert.equal(price.included[0].relationships.appPricePoint.data.id, "free-point");
  const availability = request("POST", "/v2/appAvailabilities").body;
  assert.equal(availability.data.attributes.availableInNewTerritories, true);
  const available = availability.included.filter((item) => item.attributes.available);
  assert.deepEqual(
    available.map((item) => item.relationships.territory.data.id),
    ["USA", "DEU", "FRA"],
  );
  const review = attributes(request("POST", "/v1/appStoreReviewDetails"));
  assert.equal(review.notes, text.reviewNotes);
  assert.equal(review.demoAccountRequired, false);
  assert.equal(review.contactPhone, contact.phone);
  assert.equal(
    request("POST", "/v1/appStoreReviewDetails").body.data.relationships.appStoreVersion.data.id,
    "ios-version",
  );
  const shots = plan.filter((step) => step.kind === "screenshots");
  assert.deepEqual(
    shots.map((step) => step.displayType),
    Object.keys(displayTypes),
  );
  for (const step of shots) {
    assert.deepEqual(
      step.files.map((file) => file.fileName),
      displayTypes[step.displayType].map((name) => `${name}.jpg`),
    );
    assert.equal(step.localizationId, "ios-loc");
  }
  const build = request("PATCH", "/v1/appStoreVersions/ios-version/relationships/build");
  assert.equal(build.body.data.id, "build-70");

  const serialised = JSON.stringify(plan);
  assert.ok(!serialised.includes("mac-version") && !serialised.includes("mac-loc"));
  for (const step of plan) {
    if (step.path)
      assert.ok(
        !/reviewSubmission|Submission|ReleaseRequest|PhasedRelease/.test(step.path),
        step.path,
      );
  }
  const withoutContact = planUpload(brand, emptyState(), null, localShots);
  assert.equal(
    attributes(withoutContact.find((step) => step.path === "/v1/appStoreReviewDetails"))
      .contactPhone,
    undefined,
  );

  assert.deepEqual(planUpload(brand, matchingState(brand), contact, localShots), []);
});

test("the status names every missing item and a submitted version", () => {
  const brand = loadBrand();
  const names = {};
  assert.deepEqual(statusProblems(brand, matchingState(brand), names), []);
  const broken = (edit) => {
    const state = matchingState(brand);
    edit(state);
    return statusProblems(brand, state, names);
  };
  const one = (edit, pattern) => {
    const problems = broken(edit);
    assert.equal(problems.length, 1, problems.join(" | "));
    assert.match(problems[0], pattern);
    return problems[0];
  };
  one((s) => (s.appInfoLocalization.subtitle = "Something else"), /subtitle/i);
  one((s) => (s.versionLocalization.supportUrl = ""), /support URL.*empty/i);
  one((s) => (s.appInfo.primaryCategory = null), /primary category/i);
  one((s) => (s.ageRating.gambling = null), /gambling/);
  one((s) => (s.price = { free: false, freePointId: null }), /price/i);
  const phone = one((s) => (s.reviewDetail.contactPhone = ""), /phone/i);
  for (const value of Object.values(contact)) assert.ok(!phone.includes(value));
  one((s) => delete s.screenshotSets.APP_IPAD_PRO_3GEN_129, /APP_IPAD_PRO_3GEN_129/);
  one((s) => (s.screenshotSets.APP_IPHONE_67.screenshots[1].state = "FAILED"), /FAILED/);
  one((s) => (s.build.attached = null), /No build/i);
  one(
    (s) => (s.build.attached = { id: "old", version: "60", buildAudienceType: "INTERNAL_ONLY" }),
    /INTERNAL_ONLY/,
  );
  one((s) => (s.version.appStoreState = "WAITING_FOR_REVIEW"), /WAITING_FOR_REVIEW/);
  one(
    (s) =>
      s.submissions.push({
        id: "r1",
        state: "WAITING_FOR_REVIEW",
        submittedDate: "2026-12-24T00:00:00Z",
      }),
    /submitted/i,
  );
  one(
    (s) => (s.availability.territories.DEU.contentStatuses = ["TRADER_STATUS_NOT_PROVIDED"]),
    /DEU.*TRADER_STATUS_NOT_PROVIDED/,
  );
});
