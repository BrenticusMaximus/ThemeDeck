import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/downloaded-music-picker.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React,
} }).outputText;
const context = { exports: {}, require: name => {
  if (name === "@decky/api") return { callable: () => () => { throw Error("unexpected backend call"); } };
  return {};
} };
vm.runInNewContext(code, context);
const choices = context.exports.downloadedAudioChoices;
const files = [
  { id: "downloads/b", name: "Same.M4A", path: "/b", category: "downloads" },
  { id: "downloads/a", name: "Same.M4A", path: "/a", category: "downloads" },
  { id: "previews/a", name: "Preview.mp3", path: "/p", category: "previews" },
  { id: "downloads/meta", name: "metadata.json", path: "/m", category: "downloads" },
];
assert.deepEqual(Array.from(choices(files), file => file.id), ["downloads/a", "downloads/b"]);
assert.equal(files[0].id, "downloads/b", "input not mutated");
assert.equal(choices([]).length, 0);
for (const extension of ["mp3", "aac", "flac", "ogg", "wav", "m4a"]) {
  assert.equal(choices([{ id: extension, name: `audio.${extension}`, path: "/x", category: "downloads" }]).length, 1);
}
assert.match(source, /if \(!mounted\.current \|\| selecting\.current \|\| refreshing\.current\) return/);
assert.match(source, /files\.slice\(0, limit\)/);
assert.match(source, /return \(\) => \{ mounted\.current = false; \}/);
const frontend = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
assert.match(frontend, /<DownloadedMusicPicker Button=\{ControllerButton\} onSelect=\{saveFromPath\} onCancel=\{navigateBack\}/);
console.log("Downloaded picker filters/sorts existing audio, preserves input, guards actions, and wires assignment");
