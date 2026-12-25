// Loads the brand file and renders the App Store text from it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const defaultBrandFile = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "brand.json",
);

const topStrings = [
  "appName",
  "publisher",
  "supportEmail",
  "appStoreUrl",
  "privacyUrl",
  "supportUrl",
];
const storeStrings = ["locale", "subtitle", "promotionalText", "copyright", "primaryCategory"];
const storeLists = ["description", "keywords", "reviewNotes"];

export function fill(text, brand, field = "text") {
  return text.replace(/\{([A-Za-z0-9_]+)\}/g, (_, name) => {
    if (name !== "appName" && name !== "publisher")
      throw new Error(`Brand field ${field} has the unknown placeholder {${name}}.`);
    return brand[name];
  });
}

const nonEmpty = (value) => typeof value === "string" && value.trim() !== "";

// Reads and checks the brand file; throws naming the field that is wrong.
export function loadBrand(file = defaultBrandFile) {
  const brand = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const field of topStrings) {
    if (!nonEmpty(brand[field])) throw new Error(`Brand field ${field} is missing or empty.`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(brand.supportEmail))
    throw new Error("Brand field supportEmail is not a valid address.");
  const store = brand.store;
  if (typeof store !== "object" || store === null) throw new Error("Brand field store is missing.");
  for (const field of storeStrings) {
    if (!nonEmpty(store[field])) throw new Error(`Brand field store.${field} is missing or empty.`);
  }
  for (const field of storeLists) {
    const list = store[field];
    if (!Array.isArray(list) || list.length === 0 || list.some((line) => typeof line !== "string"))
      throw new Error(`Brand field store.${field} is missing or not a list of lines.`);
  }
  if (store.keywords.some((word) => !nonEmpty(word) || word.includes(",")))
    throw new Error("Brand field store.keywords has an empty keyword or one with a comma.");
  const limits = [
    ["appName", 30],
    ["store.subtitle", 30],
    ["store.promotionalText", 170],
    ["store.description", 4000],
    ["store.keywords", 100],
    ["store.reviewNotes", 4000],
  ];
  const rendered = renderStoreText(brand);
  const values = {
    appName: rendered.name,
    "store.subtitle": rendered.subtitle,
    "store.promotionalText": rendered.promotionalText,
    "store.description": rendered.description,
    "store.keywords": rendered.keywords,
    "store.reviewNotes": rendered.reviewNotes,
  };
  for (const [field, max] of limits) {
    if (values[field].length > max)
      throw new Error(
        `Brand field ${field} has ${values[field].length} characters, more than ${max}.`,
      );
  }
  return brand;
}

// The store text with {appName} and {publisher} filled; throws on any other placeholder.
export function renderStoreText(brand) {
  const { store } = brand;
  const lines = (list, field) => list.map((line) => fill(line, brand, field)).join("\n");
  return {
    name: fill(brand.appName, brand, "appName"),
    subtitle: fill(store.subtitle, brand, "store.subtitle"),
    description: lines(store.description, "store.description"),
    keywords: store.keywords.map((word) => fill(word, brand, "store.keywords")).join(","),
    promotionalText: fill(store.promotionalText, brand, "store.promotionalText"),
    copyright: fill(store.copyright, brand, "store.copyright"),
    reviewNotes: lines(store.reviewNotes, "store.reviewNotes"),
  };
}
