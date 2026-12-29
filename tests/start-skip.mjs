import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
const sliders = source.match(/<SliderField\b[^>]*label="Start skip"[^>]*\/>/g) ?? [];
assert.equal(sliders.length, 3, "global, store, and game start-skip controls");
for (const slider of sliders) {
  assert.match(slider, /step=\{0\.25\}/);
  assert.match(slider, /value=\{(?:globalTrack|storeTrack|track)\.startOffset\}/);
  assert.match(slider, /min=\{0\}/);
  assert.match(slider, /max=\{30\}/);
  assert.match(slider, /valueSuffix="s"/);
}
console.log("All start-skip controls preserve fractional values and use quarter-second steps");
