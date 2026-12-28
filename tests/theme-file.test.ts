import assert from "node:assert/strict";
import test from "node:test";
import { parseThemeFile, themeDefaults } from "../website/.vitepress/theme/theme-file";

test("theme files round-trip without carrying wallet or connection settings", () => {
  const theme = parseThemeFile(JSON.stringify({ version: 1, theme: { mode: "dark", accent: "#60a5fa" } }));
  assert.deepEqual(theme, { ...themeDefaults, mode: "dark", accent: "#60a5fa" });
  assert.deepEqual(parseThemeFile(JSON.stringify({ version: 1, theme })), theme);
  assert.throws(() => parseThemeFile('{"version":1,"theme":{"appId":"fixture"}}'), /Unknown/);
});

test("theme files reject unsupported versions, invalid layout and CSS injection", () => {
  assert.throws(() => parseThemeFile('{"version":2,"theme":{}}'), /version/);
  assert.throws(() => parseThemeFile('{"version":1,"theme":{"layout":"table"}}'), /layout/);
  assert.throws(() => parseThemeFile('{"version":1,"theme":{"accent":"red;display:none"}}'), /accent/);
});
