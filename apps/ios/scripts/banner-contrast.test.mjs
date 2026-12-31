import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const iosDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bannerBar = fs.readFileSync(path.join(iosDir, "Pi", "Views", "BannerBar.swift"), "utf8");
const theme = fs.readFileSync(path.join(iosDir, "Pi", "Theme", "Theme.swift"), "utf8");

function palette(name) {
  const match = new RegExp(
    `static let ${name} = Color\\(light: 0x([0-9a-fA-F]{6}), dark: 0x([0-9a-fA-F]{6})\\)`,
  ).exec(theme);
  assert.ok(match, `Theme.Palette.${name} is defined with light and dark hex values`);
  return { light: match[1], dark: match[2] };
}

function luminance(hex) {
  const channel = (offset) => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test("the banner detail is readable", () => {
  const detail =
    /\.foregroundStyle\(Theme\.Palette\.(\w+)\)\s*\.accessibilityIdentifier\("banner-detail"\)/.exec(
      bannerBar,
    );
  assert.ok(detail, "BannerBar styles the banner detail with a Theme.Palette colour");
  assert.equal(detail[1], "mutedStrong");
  const text = palette(detail[1]);
  for (const banner of ["bannerWarning", "bannerError"]) {
    const background = palette(banner);
    for (const mode of ["light", "dark"]) {
      const ratio = contrast(text[mode], background[mode]);
      assert.ok(
        ratio >= 4.5,
        `${detail[1]} on ${banner} in ${mode} is ${ratio.toFixed(2)}, below 4.5`,
      );
    }
  }
});

test("the list status colours are readable", () => {
  const source = fs.readFileSync(path.join(iosDir, "Pi", "Views", "ListStatus.swift"), "utf8");
  assert.deepEqual(
    source.match(/\.foregroundStyle\([^\n]*/g),
    [".foregroundStyle(color)"],
    "the status text uses the mapped colour",
  );
  const mapping = /private var color: Color \{\s*switch banner\.tone \{([^}]*)\}/.exec(source);
  assert.ok(mapping, "ListStatus.swift maps the banner tone to a colour");
  const colors = {};
  for (const [, tones, name] of mapping[1].matchAll(/case ([.\w, ]+): Theme\.Palette\.(\w+)/g)) {
    for (const tone of tones.split(",")) colors[tone.trim().slice(1)] = name;
  }
  assert.deepEqual(Object.keys(colors).sort(), ["error", "good", "neutral", "warning"]);
  assert.equal(colors.good, "mutedStrong");
  assert.equal(colors.neutral, "mutedStrong");
  for (const mode of ["light", "dark"]) {
    const values = [colors.good, colors.warning, colors.error].map((name) =>
      palette(name)[mode].toLowerCase(),
    );
    assert.equal(new Set(values).size, 3, `the ${mode} colours differ: ${values.join(", ")}`);
  }
  const background = palette("sidebar");
  for (const name of new Set(Object.values(colors))) {
    const text = palette(name);
    for (const mode of ["light", "dark"]) {
      const ratio = contrast(text[mode], background[mode]);
      assert.ok(ratio >= 4.5, `${name} on sidebar in ${mode} is ${ratio.toFixed(2)}, below 4.5`);
    }
  }
});
