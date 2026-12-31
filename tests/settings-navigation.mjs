import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
const layout = readFileSync(new URL("../src/settings-layout.tsx", import.meta.url), "utf8");
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

assert.equal(pkg.version, "4.4.0-settings.1");
assert.match(readme, /Settings navigation \(4\.4\.0-settings\.1 test build\)/);
assert.match(source, /<QuickSettings \/>/);
assert.match(source, /"\/themedeck\/settings"/);
assert.ok(source.indexOf('"/themedeck/settings"') < source.indexOf('"/themedeck/:appid"'), "specific route precedes app ID route");
assert.match(source, /routerHook\.removeRoute\("\/themedeck\/settings"\)/);
assert.doesNotMatch(source, /\? "\(x\)" : "\( \)"/, "no text-based radio markers");
for (const id of ["playback", "appearance", "volume", "music", "support"]) assert.match(layout, new RegExp(`\\["${id}"`));
for (const label of ["Master volume", "Game-page autoplay", "Hover music", "Open Settings…"]) assert.match(source, new RegExp(label.replace("…", "…")));
assert.match(source, /<SettingsChoice label="Stop music after pressing Play"/);
assert.match(source, /<SettingsChoice label="Card anchor"/);
assert.match(source, /<SettingsChoice label="Volume mode"/);
assert.match(source, /<SettingsChoice label="Games to include"/);
assert.match(source, /Start auto-assign/);
assert.match(source, /bulkAssign\.running && <div/);
assert.match(source, /settingsMountedRef\.current = false/);
assert.equal((source.match(/label="Start skip"/g) ?? []).length, 1, "shared playlist editor only");
assert.equal((source.match(/label="Master volume"/g) ?? []).length, 2, "quick panel and volume category");
console.log("Settings navigation: compact panel, categorized page, native choices, cleanup, and shared playlist editor passed");
