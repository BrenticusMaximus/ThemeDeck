import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
assert.match(source, />\s*Choose Music\.\.\.\s*<\/MenuItem>/);
assert.ok(!source.includes("Choose ThemeDeck music..."), "instructions match context-menu copy");
assert.ok(source.includes('[aria-label="Choose ThemeDeck music"]'), "Now Playing focus selector preserved");
console.log("Short context-menu label and matching instructions; Now Playing selector preserved");
