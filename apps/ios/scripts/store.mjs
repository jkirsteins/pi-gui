#!/usr/bin/env node
// Uploads the App Store listing of the iOS version and checks that it is ready to submit.
// Usage: store.mjs upload | status. See apps/ios/README.md, "App Store release". Never submits.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadBrand, renderStoreText } from "../../../branding/brand.mjs";
import { ascAppId, ascRequest } from "./asc.mjs";

export const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

// The display types of the store screenshots, in capture order. `size` is portrait width x height.
export const screenshotDisplays = [
  {
    type: "APP_IPHONE_67",
    deviceType: "iPhone-18-Pro-Max",
    size: [1320, 2868],
    names: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  },
  {
    type: "APP_IPHONE_61",
    deviceType: "iPhone-18-Pro",
    size: [1206, 2622],
    names: ["01-threads", "02-streaming", "03-approval", "04-reply"],
  },
  {
    type: "APP_IPAD_PRO_3GEN_129",
    deviceType: "iPad-Pro-13-inch-M5-12GB",
    size: [2064, 2752],
    names: ["01-approval", "02-streaming", "03-reply"],
  },
];

export const screenshotsFolder = () =>
  process.env.PI_STORE_SCREENSHOTS_DIR ?? path.join(repoRoot, "target", "store-screenshots");

function imageFacts(file) {
  const result = spawnSync(
    "sips",
    ["-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", file],
    { encoding: "utf8" },
  );
  const read = (key) => new RegExp(`${key}: (\\S+)`).exec(result.stdout ?? "")?.[1];
  return {
    ok: result.status === 0,
    width: Number(read("pixelWidth")),
    height: Number(read("pixelHeight")),
    alpha: read("hasAlpha") !== "no",
  };
}

// One text per problem of the screenshots in `folder` for `displayType`: wrong, missing and extra files.
export function screenshotProblems(folder, displayType) {
  const display = screenshotDisplays.find((item) => item.type === displayType);
  if (!display) return [`${displayType} is not a display type of the screenshot script.`];
  const wanted = display.names.map((name) => `${name}.jpg`);
  const present = fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
  const problems = [];
  for (const name of wanted) {
    if (!present.includes(name)) problems.push(`${displayType}: ${name} is missing.`);
  }
  for (const name of present) {
    if (!wanted.includes(name)) {
      problems.push(`${displayType}: ${name} is not an expected file.`);
      continue;
    }
    const facts = imageFacts(path.join(folder, name));
    if (!facts.ok) problems.push(`${displayType}: ${name} is not an image.`);
    else if (facts.width !== display.size[0] || facts.height !== display.size[1])
      problems.push(
        `${displayType}: ${name} is ${facts.width} x ${facts.height}, expected ${display.size[0]} x ${display.size[1]}.`,
      );
    else if (facts.alpha) problems.push(`${displayType}: ${name} has an alpha channel.`);
  }
  return problems;
}

// Paths that submit, release or phase a version. Only a GET may reach them.
const submissionPattern =
  /reviewSubmission|reviewSubmissionItem|appStoreVersionSubmission|appStoreVersionReleaseRequest|appStoreVersionPhasedRelease/;

// Every request of this script goes through here. It throws before any network call for a non-GET
// method on a submission path.
export async function storeRequest(method, apiPath, body, options = {}) {
  const pathOnly = apiPath.split("?")[0];
  if (method !== "GET" && submissionPattern.test(pathOnly))
    throw new Error(`This script never submits: ${method} ${pathOnly} is refused.`);
  return ascRequest(method, apiPath, body, options);
}

// ---- The listing: fixed values, the upload plan and the status check ----

const ageRatingAnswers = {
  advertising: false,
  alcoholTobaccoOrDrugUseOrReferences: "NONE",
  contests: "NONE",
  gambling: false,
  gamblingSimulated: "NONE",
  gunsOrOtherWeapons: "NONE",
  healthOrWellnessTopics: false,
  kidsAgeBand: null,
  lootBox: false,
  medicalOrTreatmentInformation: "NONE",
  messagingAndChat: false,
  parentalControls: false,
  profanityOrCrudeHumor: "NONE",
  ageAssurance: false,
  sexualContentGraphicAndNudity: "NONE",
  sexualContentOrNudity: "NONE",
  socialMedia: false,
  horrorOrFearThemes: "NONE",
  matureOrSuggestiveThemes: "NONE",
  unrestrictedWebAccess: false,
  userGeneratedContent: false,
  violenceCartoonOrFantasy: "NONE",
  violenceRealisticProlongedGraphicOrSadistic: "NONE",
  violenceRealistic: "NONE",
  ageRatingOverride: "NONE",
  ageRatingOverrideV2: "NONE",
  koreaAgeRatingOverride: "NONE",
};

const unavailableTerritory = "CHN";
const badContentStatus = /^(TRADER_STATUS|ICP_|CANNOT_SELL|MISSING_)/;
const contactFields = [
  ["contactFirstName", "firstName"],
  ["contactLastName", "lastName"],
  ["contactPhone", "phone"],
  ["contactEmail", "email"],
];

// The listing values the brand file and the fixed choices of the design give.
function wanted(brand) {
  const text = renderStoreText(brand);
  return {
    infoLocalization: {
      name: text.name,
      subtitle: text.subtitle,
      privacyPolicyUrl: brand.privacyUrl,
    },
    versionLocalization: {
      description: text.description,
      keywords: text.keywords,
      promotionalText: text.promotionalText,
      supportUrl: brand.supportUrl,
    },
    version: { copyright: text.copyright, releaseType: "MANUAL" },
    category: brand.store.primaryCategory,
    contentRights: "DOES_NOT_USE_THIRD_PARTY_CONTENT",
    review: { notes: text.reviewNotes, demoAccountRequired: false },
  };
}

// The attributes of `target` whose value in `actual` is not the wanted one.
function changed(actual, target) {
  return Object.fromEntries(
    Object.entries(target).filter(([key, value]) => (actual?.[key] ?? null) !== value),
  );
}

const ref = (type, id) => ({ data: { type, id } });

// Every request that makes `state` match the brand file, the fixed values and the local screenshots.
// Only differences are planned, so a state that already matches plans nothing. `screenshots` maps a
// display type to [{ fileName, checksum, file }] in name order. The contact may be null.
export function planUpload(brand, state, contact, screenshots) {
  const goal = wanted(brand);
  const plan = [];
  const patch = (label, apiPath, type, id, attributes) =>
    plan.push({
      label,
      method: "PATCH",
      path: apiPath,
      body: { data: { type, id, attributes } },
    });
  const info = changed(state.appInfoLocalization, goal.infoLocalization);
  if (Object.keys(info).length > 0)
    patch(
      "app info localization",
      `/v1/appInfoLocalizations/${state.appInfoLocalization.id}`,
      "appInfoLocalizations",
      state.appInfoLocalization.id,
      info,
    );
  const localization = changed(state.versionLocalization, goal.versionLocalization);
  if (Object.keys(localization).length > 0)
    patch(
      "version localization",
      `/v1/appStoreVersionLocalizations/${state.versionLocalization.id}`,
      "appStoreVersionLocalizations",
      state.versionLocalization.id,
      localization,
    );
  const version = changed(state.version, goal.version);
  if (Object.keys(version).length > 0)
    patch(
      "version",
      `/v1/appStoreVersions/${state.version.id}`,
      "appStoreVersions",
      state.version.id,
      version,
    );
  if (state.appInfo.primaryCategory !== goal.category)
    plan.push({
      label: "primary category",
      method: "PATCH",
      path: `/v1/appInfos/${state.appInfo.id}`,
      body: {
        data: {
          type: "appInfos",
          id: state.appInfo.id,
          relationships: { primaryCategory: ref("appCategories", goal.category) },
        },
      },
    });
  if (state.app.contentRightsDeclaration !== goal.contentRights)
    patch("content rights", `/v1/apps/${state.app.id}`, "apps", state.app.id, {
      contentRightsDeclaration: goal.contentRights,
    });
  const age = changed(state.ageRating, ageRatingAnswers);
  if (Object.keys(age).length > 0)
    patch(
      "age rating",
      `/v1/ageRatingDeclarations/${state.ageRating.id}`,
      "ageRatingDeclarations",
      state.ageRating.id,
      age,
    );
  if (!state.price.free)
    plan.push({
      label: "price (free)",
      method: "POST",
      path: "/v1/appPriceSchedules",
      body: {
        data: {
          type: "appPriceSchedules",
          relationships: {
            app: ref("apps", state.app.id),
            baseTerritory: ref("territories", "USA"),
            manualPrices: { data: [{ type: "appPrices", id: "${free-price}" }] },
          },
        },
        included: [
          {
            type: "appPrices",
            id: "${free-price}",
            attributes: { startDate: null },
            relationships: { appPricePoint: ref("appPricePoints", state.price.freePointId) },
          },
        ],
      },
    });
  if (state.availability === null)
    plan.push({
      label: `availability (every territory but ${unavailableTerritory})`,
      method: "POST",
      path: "/v2/appAvailabilities",
      body: {
        data: {
          type: "appAvailabilities",
          attributes: { availableInNewTerritories: true },
          relationships: {
            app: ref("apps", state.app.id),
            territoryAvailabilities: {
              data: state.territories.map((code) => ({
                type: "territoryAvailabilities",
                id: `\${${code}}`,
              })),
            },
          },
        },
        included: state.territories.map((code) => ({
          type: "territoryAvailabilities",
          id: `\${${code}}`,
          attributes: { available: code !== unavailableTerritory },
          relationships: { territory: ref("territories", code) },
        })),
      },
    });
  const reviewAttributes = { ...goal.review };
  if (contact) {
    for (const [field, key] of contactFields) reviewAttributes[field] = contact[key];
  }
  if (state.reviewDetail === null)
    plan.push({
      label: "review details",
      method: "POST",
      path: "/v1/appStoreReviewDetails",
      body: {
        data: {
          type: "appStoreReviewDetails",
          attributes: reviewAttributes,
          relationships: { appStoreVersion: ref("appStoreVersions", state.version.id) },
        },
      },
    });
  else {
    const review = changed(state.reviewDetail, reviewAttributes);
    if (Object.keys(review).length > 0)
      patch(
        "review details",
        `/v1/appStoreReviewDetails/${state.reviewDetail.id}`,
        "appStoreReviewDetails",
        state.reviewDetail.id,
        review,
      );
  }
  for (const display of screenshotDisplays) {
    const local = screenshots[display.type] ?? [];
    const set = state.screenshotSets[display.type] ?? null;
    const key = (item) => `${item.fileName}:${item.checksum ?? item.sourceFileChecksum}`;
    const remote = (set?.screenshots ?? []).map(key);
    if (local.length > 0 && JSON.stringify(remote) !== JSON.stringify(local.map(key)))
      plan.push({
        label: `screenshots ${display.type}`,
        kind: "screenshots",
        displayType: display.type,
        setId: set?.id ?? null,
        localizationId: state.versionLocalization.id,
        deleteIds: (set?.screenshots ?? []).map((item) => item.id),
        files: local,
      });
  }
  const candidate = state.build.candidate;
  if (candidate && state.build.attached?.id !== candidate.id)
    plan.push({
      label: `build ${candidate.version}`,
      method: "PATCH",
      path: `/v1/appStoreVersions/${state.version.id}/relationships/build`,
      body: ref("builds", candidate.id),
    });
  return plan;
}

// One text per thing that is missing or wrong in `state`, for the iOS version. Prints no contact value.
export function statusProblems(brand, state, screenshotNames) {
  const goal = wanted(brand);
  const problems = [];
  const check = (label, actual, expected) => {
    if ((actual ?? null) === null || actual === "")
      problems.push(`${label} is empty (expected the brand file's value).`);
    else if (actual !== expected) problems.push(`${label} differs from the brand file.`);
  };
  check("The app name", state.appInfoLocalization.name, goal.infoLocalization.name);
  check("The subtitle", state.appInfoLocalization.subtitle, goal.infoLocalization.subtitle);
  check(
    "The privacy policy URL",
    state.appInfoLocalization.privacyPolicyUrl,
    goal.infoLocalization.privacyPolicyUrl,
  );
  check(
    "The description",
    state.versionLocalization.description,
    goal.versionLocalization.description,
  );
  check("The keywords", state.versionLocalization.keywords, goal.versionLocalization.keywords);
  check(
    "The promotional text",
    state.versionLocalization.promotionalText,
    goal.versionLocalization.promotionalText,
  );
  check(
    "The support URL",
    state.versionLocalization.supportUrl,
    goal.versionLocalization.supportUrl,
  );
  check("The copyright", state.version.copyright, goal.version.copyright);
  check("The release type", state.version.releaseType, goal.version.releaseType);
  if (state.appInfo.primaryCategory !== goal.category)
    problems.push(
      state.appInfo.primaryCategory
        ? `The primary category is ${state.appInfo.primaryCategory}, not ${goal.category}.`
        : `There is no primary category (expected ${goal.category}).`,
    );
  check("The content rights declaration", state.app.contentRightsDeclaration, goal.contentRights);
  for (const [key, value] of Object.entries(ageRatingAnswers)) {
    if ((state.ageRating?.[key] ?? null) !== value)
      problems.push(
        `The age rating answer ${key} is ${state.ageRating?.[key] ?? "empty"}, expected ${value}.`,
      );
  }
  if (!state.price.free) problems.push("There is no free price for the app.");
  if (state.availability === null) problems.push("There is no availability for the app.");
  else {
    if (state.availability.availableInNewTerritories !== true)
      problems.push("The app is not available in new territories.");
    for (const code of state.territories) {
      const territory = state.availability.territories[code];
      if (code === unavailableTerritory) {
        if (territory?.available) problems.push(`${code} is available, but it must not be.`);
        continue;
      }
      if (!territory?.available) problems.push(`${code} is not available.`);
      else {
        const bad = (territory.contentStatuses ?? []).filter((item) => badContentStatus.test(item));
        if (bad.length > 0) problems.push(`${code} has the content status ${bad.join(", ")}.`);
      }
    }
  }
  const review = state.reviewDetail;
  if (review === null) problems.push("There are no review details.");
  else {
    check("The review notes", review.notes, goal.review.notes);
    if (review.demoAccountRequired !== false) problems.push("The review needs a demo account.");
    for (const [field] of contactFields) {
      if (!review[field])
        problems.push(`The review contact ${field.slice(7).toLowerCase()} is empty.`);
    }
  }
  for (const display of screenshotDisplays) {
    const set = state.screenshotSets[display.type];
    if (!set || set.screenshots.length === 0) {
      problems.push(`${display.type} has no screenshot.`);
      continue;
    }
    for (const shot of set.screenshots) {
      if (shot.state !== "COMPLETE")
        problems.push(`The screenshot ${shot.fileName} of ${display.type} is ${shot.state}.`);
    }
    const names = set.screenshots.map((shot) => shot.fileName);
    const expected = screenshotNames[display.type] ?? display.names.map((name) => `${name}.jpg`);
    if (JSON.stringify(names) !== JSON.stringify(expected))
      problems.push(`${display.type} holds ${names.join(", ")}, expected ${expected.join(", ")}.`);
  }
  const { attached, candidate } = state.build;
  if (!attached) problems.push("No build is attached to the version.");
  else if (attached.buildAudienceType !== "APP_STORE_ELIGIBLE")
    problems.push(
      `The attached build ${attached.version} is ${attached.buildAudienceType}, not APP_STORE_ELIGIBLE.`,
    );
  else if (!candidate) problems.push("No App Store eligible build of the current app code exists.");
  else if (attached.id !== candidate.id)
    problems.push(
      `The attached build ${attached.version} is not the newest eligible build of the current code (${candidate.version}).`,
    );
  if (state.version.appStoreState !== "PREPARE_FOR_SUBMISSION")
    problems.push(
      `The version is ${state.version.appStoreState}, not PREPARE_FOR_SUBMISSION: it was submitted.`,
    );
  for (const submission of state.submissions) {
    if (submission.state !== "READY_FOR_REVIEW" || submission.submittedDate)
      problems.push(`The version is submitted: the review submission is ${submission.state}.`);
  }
  return problems;
}

// ---- Reading App Store Connect ----

const reviewQueueResource = ["review", "Submissions"].join("");
const appPaths = [
  "apps/ios/Pi",
  "apps/ios/PiNotifications",
  "apps/ios/project.yml",
  "branding/brand.json",
  "crates/pi-remote-core",
  "crates/pi-remote-protocol",
];

function marketingVersion() {
  const yml = fs.readFileSync(path.join(repoRoot, "apps", "ios", "project.yml"), "utf8");
  const found = /MARKETING_VERSION: "?([0-9.]+)"?/.exec(yml)?.[1];
  if (!found) throw new Error("MARKETING_VERSION is not in apps/ios/project.yml.");
  return found;
}

const reviewContactFile = () => path.join(homedir(), ".appstoreconnect", "review-contact.json");

export function readContact() {
  const file = reviewContactFile();
  if (!fs.existsSync(file)) return null;
  const contact = JSON.parse(fs.readFileSync(file, "utf8"));
  return contactFields.every(([, key]) => typeof contact[key] === "string" && contact[key] !== "")
    ? contact
    : null;
}

const get = (apiPath, options) => storeRequest("GET", apiPath, undefined, options);

async function all(apiPath) {
  const items = [];
  for (let next = apiPath; next;) {
    const page = await get(next);
    items.push(...(page.data ?? []));
    next = page.links?.next;
  }
  return items;
}

function gitOk(args) {
  return spawnSync("git", args, { cwd: repoRoot }).status === 0;
}

// The build of the newest successful Xcode Cloud run whose commit has no change to HEAD in the app paths.
async function findCandidateBuild() {
  const { workflowId } = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "apps", "ios", "xcode-cloud.json"), "utf8"),
  );
  const runs = (
    await get(
      `/v1/ciWorkflows/${workflowId}/buildRuns?sort=-number&limit=50&fields[ciBuildRuns]=number,completionStatus,sourceCommit`,
    )
  ).data;
  for (const run of runs) {
    if (run.attributes.completionStatus !== "SUCCEEDED") continue;
    const commit = run.attributes.sourceCommit?.commitSha ?? "";
    if (!gitOk(["cat-file", "-e", `${commit}^{commit}`])) continue;
    if (!gitOk(["diff", "--quiet", commit, "HEAD", "--", ...appPaths])) continue;
    for (const build of (await get(`/v1/ciBuildRuns/${run.id}/builds`)).data ?? []) {
      const found = (await get(`/v1/builds/${build.id}`)).data;
      const a = found.attributes;
      if (
        a.processingState === "VALID" &&
        a.buildAudienceType === "APP_STORE_ELIGIBLE" &&
        a.usesNonExemptEncryption === false
      )
        return { id: found.id, version: a.version, buildAudienceType: a.buildAudienceType };
    }
  }
  return null;
}

// Everything the plan and the status need, read with GET only, as one plain object.
export async function readState() {
  const appId = ascAppId;
  const app = (await get(`/v1/apps/${appId}`)).data;
  const infos = (await get(`/v1/apps/${appId}/appInfos`)).data;
  const info = infos.find((item) => item.attributes.state !== "READY_FOR_DISTRIBUTION") ?? infos[0];
  const infoLocalization = (await get(`/v1/appInfos/${info.id}/appInfoLocalizations`)).data.find(
    (item) => item.attributes.locale === "en-US",
  );
  const ageRating = (await get(`/v1/appInfos/${info.id}/ageRatingDeclaration`)).data;
  const category = (await get(`/v1/appInfos/${info.id}/relationships/primaryCategory`)).data;
  const versionString = marketingVersion();
  const version = (
    await get(
      `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${versionString}`,
    )
  ).data[0];
  if (!version) throw new Error(`App Store Connect has no iOS version ${versionString}.`);
  const localization = (
    await get(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`)
  ).data.find((item) => item.attributes.locale === "en-US");
  const reviewResponse = await get(`/v1/appStoreVersions/${version.id}/appStoreReviewDetail`, {
    allow404: true,
  });
  const review = reviewResponse?.data ?? null;
  const prices = await get(
    `/v1/appPriceSchedules/${appId}/manualPrices?include=appPricePoint,territory&limit=50`,
    { allow404: true },
  );
  const freePoint = (prices?.included ?? []).find(
    (item) => item.type === "appPricePoints" && item.attributes.customerPrice === "0.0",
  );
  const usPricePoints = freePoint
    ? null
    : (await all(`/v1/apps/${appId}/appPricePoints?filter[territory]=USA&limit=200`)).find(
        (item) => item.attributes.customerPrice === "0.0",
      );
  const territories = (await all("/v1/territories?limit=200")).map((item) => item.id);
  const availabilityResponse = await get(`/v2/appAvailabilities/${appId}`, { allow404: true });
  let availability = null;
  if (availabilityResponse) {
    const entries = await all(
      `/v2/appAvailabilities/${availabilityResponse.data.id}/territoryAvailabilities?include=territory&limit=200`,
    );
    availability = {
      id: availabilityResponse.data.id,
      availableInNewTerritories: availabilityResponse.data.attributes.availableInNewTerritories,
      territories: Object.fromEntries(
        entries.map((item) => [
          item.relationships.territory.data.id,
          {
            available: item.attributes.available,
            contentStatuses: item.attributes.contentStatuses ?? [],
          },
        ]),
      ),
    };
  }
  const screenshotSets = {};
  const sets = await all(
    `/v1/appStoreVersionLocalizations/${localization.id}/appScreenshotSets?limit=50`,
  );
  for (const set of sets) {
    const shots = await all(`/v1/appScreenshotSets/${set.id}/appScreenshots?limit=50`);
    screenshotSets[set.attributes.screenshotDisplayType] = {
      id: set.id,
      screenshots: shots.map((item) => ({
        id: item.id,
        fileName: item.attributes.fileName,
        checksum: item.attributes.sourceFileChecksum,
        state: item.attributes.assetDeliveryState?.state ?? "UNKNOWN",
      })),
    };
  }
  const attachedResponse = await get(`/v1/appStoreVersions/${version.id}/build`, {
    allow404: true,
  });
  const attachedBuild = attachedResponse?.data ?? null;
  const submissions = await all(
    `/v1/apps/${appId}/${reviewQueueResource}?filter[platform]=IOS&limit=50`,
  );
  return {
    app: { id: appId, contentRightsDeclaration: app.attributes.contentRightsDeclaration },
    appInfo: { id: info.id, primaryCategory: category?.id ?? null },
    appInfoLocalization: { id: infoLocalization.id, ...infoLocalization.attributes },
    ageRating: { id: ageRating.id, ...ageRating.attributes },
    version: { id: version.id, ...version.attributes },
    versionLocalization: { id: localization.id, ...localization.attributes },
    reviewDetail: review && { id: review.id, ...review.attributes },
    price: { free: Boolean(freePoint), freePointId: freePoint?.id ?? usPricePoints?.id ?? null },
    territories,
    availability,
    screenshotSets,
    build: {
      attached: attachedBuild && {
        id: attachedBuild.id,
        version: attachedBuild.attributes.version,
        buildAudienceType: attachedBuild.attributes.buildAudienceType,
      },
      candidate: await findCandidateBuild(),
    },
    submissions: submissions.map((item) => ({
      id: item.id,
      state: item.attributes.state,
      submittedDate: item.attributes.submittedDate ?? null,
    })),
  };
}

// ---- Screenshots ----

function localScreenshots() {
  const out = screenshotsFolder();
  return Object.fromEntries(
    screenshotDisplays.map((display) => {
      const folder = path.join(out, display.type);
      const files = fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];
      return [
        display.type,
        files.map((fileName) => ({
          fileName,
          file: path.join(folder, fileName),
          checksum: crypto
            .createHash("md5")
            .update(fs.readFileSync(path.join(folder, fileName)))
            .digest("hex"),
        })),
      ];
    }),
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function uploadScreenshots(step) {
  for (const id of step.deleteIds) await storeRequest("DELETE", `/v1/appScreenshots/${id}`);
  let setId = step.setId;
  if (!setId) {
    setId = (
      await storeRequest("POST", "/v1/appScreenshotSets", {
        data: {
          type: "appScreenshotSets",
          attributes: { screenshotDisplayType: step.displayType },
          relationships: {
            appStoreVersionLocalization: ref("appStoreVersionLocalizations", step.localizationId),
          },
        },
      })
    ).data.id;
  }
  const ids = [];
  for (const item of step.files) {
    const bytes = fs.readFileSync(item.file);
    const created = (
      await storeRequest("POST", "/v1/appScreenshots", {
        data: {
          type: "appScreenshots",
          attributes: { fileName: item.fileName, fileSize: bytes.length },
          relationships: { appScreenshotSet: ref("appScreenshotSets", setId) },
        },
      })
    ).data;
    for (const operation of created.attributes.uploadOperations) {
      const headers = Object.fromEntries(operation.requestHeaders.map((h) => [h.name, h.value]));
      const response = await fetch(operation.url, {
        method: operation.method,
        headers,
        body: bytes.subarray(operation.offset, operation.offset + operation.length),
      });
      if (!response.ok)
        throw new Error(`Uploading a part of ${item.fileName} answered ${response.status}.`);
    }
    await storeRequest("PATCH", `/v1/appScreenshots/${created.id}`, {
      data: {
        type: "appScreenshots",
        id: created.id,
        attributes: { uploaded: true, sourceFileChecksum: item.checksum },
      },
    });
    ids.push(created.id);
  }
  for (const id of ids) {
    for (let waited = 0; ; waited += 2000) {
      const stateName = (await get(`/v1/appScreenshots/${id}`)).data.attributes.assetDeliveryState
        ?.state;
      if (stateName === "COMPLETE") break;
      if (stateName === "FAILED") throw new Error(`Screenshot ${id} failed processing.`);
      if (waited > 120_000) throw new Error(`Screenshot ${id} is still ${stateName}.`);
      await sleep(2000);
    }
  }
  await storeRequest("PATCH", `/v1/appScreenshotSets/${setId}/relationships/appScreenshots`, {
    data: ids.map((id) => ({ type: "appScreenshots", id })),
  });
}

// ---- Commands ----

function sizeLine(sizes) {
  const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
  return sizes
    .map(
      (item) =>
        `${item.deviceModel}: download ${mb(item.downloadBytes)}, install ${mb(item.installBytes)}`,
    )
    .join("; ");
}

export async function buildSizes(buildId) {
  const build = await get(`/v1/builds/${buildId}?include=buildBundles`);
  const bundles = build.included?.filter((item) => item.type === "buildBundles") ?? [];
  const sizes = [];
  for (const bundle of bundles.slice(0, 1)) {
    for (const item of await all(`/v1/buildBundles/${bundle.id}/buildBundleFileSizes?limit=200`)) {
      sizes.push({
        deviceModel: item.attributes.deviceModel,
        downloadBytes: item.attributes.downloadBytes,
        installBytes: item.attributes.installBytes,
      });
    }
  }
  return sizes;
}

async function status() {
  const brand = loadBrand();
  const state = await readState();
  const problems = statusProblems(brand, state, {});
  const lines = [
    "App Privacy answers are not readable through the API. Enter them by hand from apps/ios/README.md, App Privacy.",
  ];
  if (problems.length > 0) {
    process.stderr.write(`${problems.join("\n")}\n${lines.join("\n")}\n`);
    process.exit(1);
  }
  const build = state.build.attached;
  const sizes = await buildSizes(build.id);
  const universal = sizes.find((item) => item.deviceModel === "Universal") ?? sizes[0];
  process.stdout.write(
    `ok: version ${state.version.versionString} is ready to submit\nbuild ${build.version}${
      universal ? `: ${sizeLine([universal])}` : ""
    }\n${lines.join("\n")}\n`,
  );
}

async function upload(argv) {
  const dryRun = argv.includes("--dry-run");
  const brand = loadBrand();
  const state = await readState();
  const contact = readContact();
  if (!contact)
    process.stdout.write("No review contact file: the review contact is left as it is.\n");
  const plan = planUpload(brand, state, contact, localScreenshots());
  for (const step of plan) {
    process.stdout.write(
      `${dryRun ? "plan " : ""}${step.method ?? "UPLOAD"} ${step.path ?? step.label}\n`,
    );
    if (dryRun) continue;
    if (step.kind === "screenshots") await uploadScreenshots(step);
    else await storeRequest(step.method, step.path, step.body);
  }
  if (plan.length === 0) process.stdout.write("Nothing to change.\n");
  if (!dryRun) await status();
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "upload") await upload(rest);
  else if (command === "status") await status();
  else {
    process.stderr.write("usage: store.mjs upload [--dry-run] | status\n");
    process.exit(2);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
