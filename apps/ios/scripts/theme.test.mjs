import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const views = path.join(root, "apps", "ios", "Pi", "Views");
const themeFile = path.join(root, "apps", "ios", "Pi", "Theme", "Theme.swift");

const direct = [
  "--sidebar",
  "--main",
  "--surface",
  "--surface-muted",
  "--line",
  "--line-strong",
  "--text",
  "--text-strong",
  "--muted",
  "--muted-strong",
  "--muted-soft",
  "--accent",
  "--error",
  "--success",
  "--warning",
  "--merged",
];
const mixes = {
  doneInk: ["--success", 0.4, "--text-strong"],
  mergedInk: ["--merged", 0.4, "--text-strong"],
  closedInk: ["--error", 0.4, "--text-strong"],
  bannerGood: ["--success", 0.14, "--main"],
  bannerWarning: ["--warning", 0.14, "--main"],
  bannerError: ["--error", 0.1, "--main"],
};
const screens = [
  "RootView",
  "ThreadListView",
  "ThreadRowView",
  "ThreadScreen",
  "BannerBar",
  "PairView",
  "ScannerSheet",
];
const forbidden = [
  [/\.font\(\./, ".font(."],
  [/\bColor\.(?!clear\b)/, "Color. (other than Color.clear)"],
  [/\bColor\(/, "Color("],
  [/\.foregroundStyle\(\./, ".foregroundStyle(."],
  [/\.tint\(\./, ".tint(."],
  [/\.background\(\./, ".background(."],
  [/Image\(systemName: "/, 'Image(systemName: "'],
];
const space = {
  xxs: "--space-0-5",
  xs: "--space-1",
  sm: "--space-2",
  md: "--space-3",
  lg: "--space-4",
  xl: "--space-6",
};
const radius = { sm: "--radius-sm", md: "--radius-md", lg: "--radius-lg", xl: "--radius-xl" };

const camel = (token) => token.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase());
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (channels) => channels.map((c) => c.toString(16).padStart(2, "0")).join("");
const mix = (a, p, b) => hex(rgb(a).map((c, i) => Math.round(p * c + (1 - p) * rgb(b)[i])));

function enumBody(source, name) {
  const match = source.match(new RegExp(`enum ${name} \\{([\\s\\S]*?)\\n    \\}`));
  assert.ok(match, `Theme.swift has no enum ${name}`);
  return match[1];
}

test("the iOS theme matches the desktop Default theme and the screens use it", async () => {
  const { themeTokensFor } = await import(
    path.join(root, "apps", "desktop", "contracts", "theme.ts")
  );
  const tokens = {
    light: themeTokensFor("default", "light"),
    dark: themeTokensFor("default", "dark"),
  };
  assert.ok(fs.existsSync(themeFile), "apps/ios/Pi/Theme/Theme.swift is missing");
  const swift = fs.readFileSync(themeFile, "utf8");
  const problems = [];

  const expected = {};
  for (const token of direct) {
    expected[camel(token)] = ["light", "dark"].map((v) =>
      tokens[v][token].replace("#", "").toLowerCase(),
    );
  }
  for (const [name, [a, p, b]] of Object.entries(mixes)) {
    expected[name] = ["light", "dark"].map((v) => mix(tokens[v][a], p, tokens[v][b]));
  }
  const found = {};
  for (const m of swift.matchAll(
    /^\s*static let (\w+) = Color\(light: 0x([0-9a-fA-F]{6}), dark: 0x([0-9a-fA-F]{6})\)\s*$/gm,
  )) {
    found[m[1]] = [m[2].toLowerCase(), m[3].toLowerCase()];
  }
  for (const [name, want] of Object.entries(expected)) {
    if (!found[name]) problems.push(`Theme.swift has no colour ${name}`);
    else if (found[name][0] !== want[0] || found[name][1] !== want[1]) {
      problems.push(
        `${name}: found light ${found[name][0]} dark ${found[name][1]}, want light ${want[0]} dark ${want[1]}`,
      );
    }
  }
  for (const name of Object.keys(found)) {
    if (!expected[name])
      problems.push(`Theme.swift has the colour ${name}, which is not in the table`);
  }

  const css = fs.readFileSync(
    path.join(root, "apps", "desktop", "src", "styles", "tokens.css"),
    "utf8",
  );
  const cssPx = (variable) => Number(css.match(new RegExp(`${variable}:\\s*(\\d+)px`))?.[1]);
  for (const [group, table] of [
    ["Space", space],
    ["Radius", radius],
  ]) {
    const body = enumBody(swift, group);
    for (const [name, variable] of Object.entries(table)) {
      const value = Number(body.match(new RegExp(`static let ${name}: CGFloat = (\\d+)\\b`))?.[1]);
      if (Number.isNaN(value)) problems.push(`Theme.${group}.${name} is missing`);
      else if (value !== cssPx(variable))
        problems.push(`Theme.${group}.${name} is ${value}, ${variable} is ${cssPx(variable)}`);
    }
  }

  if (!/enum Touch \{[^}]*static let target: CGFloat = 44\b/.test(swift)) {
    problems.push("Theme.Touch.target must be `static let target: CGFloat = 44`");
  }

  for (const screen of screens) {
    const file = path.join(views, `${screen}.swift`);
    if (!fs.existsSync(file)) {
      problems.push(`${screen}.swift is missing`);
      continue;
    }
    fs.readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const [pattern, label] of forbidden) {
          if (pattern.test(line)) problems.push(`${screen}.swift:${i + 1} uses ${label}`);
        }
      });
  }
  assert.deepEqual(problems, []);
});
