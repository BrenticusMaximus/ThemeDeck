import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/local-browser-preferences.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const values = new Map();
const context = {
  exports: {},
  window: { localStorage: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } },
};
vm.runInNewContext(code, context);
const { readLastMusicDirectory, rememberMusicDirectory } = context.exports;
assert.equal(readLastMusicDirectory("/home"), "/home");
assert.equal(readLastMusicDirectory(), undefined);
rememberMusicDirectory("/media/My Music");
assert.equal(readLastMusicDirectory("/home"), "/media/My Music");
rememberMusicDirectory("");
assert.equal(readLastMusicDirectory(), "/media/My Music");
rememberMusicDirectory("D:\\Music\\Themes");
assert.equal(readLastMusicDirectory(), "D:\\Music\\Themes");
context.window.localStorage = {
  getItem() { throw Error("unavailable"); },
  setItem() { throw Error("quota"); },
};
assert.equal(readLastMusicDirectory("/fallback"), "/fallback");
assert.doesNotThrow(() => rememberMusicDirectory("/music"));
const frontend = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
assert.match(frontend, /rememberMusicDirectory\(listing\.path\)/);
assert.match(frontend, /refreshDirectory\(readLastMusicDirectory\(roots\?\.home \|\| undefined\)\)/);
console.log("Local music folder preferences: first-use, remembered paths, Windows, storage failures");
