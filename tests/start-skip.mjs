import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/index.tsx", import.meta.url), "utf8");
const sliders = source.match(/<SliderField\b[^>]*label="Start skip"[^>]*\/>/g) ?? [];
assert.equal(sliders.length, 1, "one shared playlist editor for game, ambient, and Store start skip");
assert.match(source, /const ChangeGlobalTheme = \(\) => <ChangeTheme scope="global"/);
assert.match(source, /const ChangeStoreTheme = \(\) => <ChangeTheme scope="store"/);
for (const slider of sliders) {
  assert.match(slider, /step=\{0\.25\}/);
  assert.match(slider, /value=\{(?:globalTrack|storeTrack|track)\.startOffset\}/);
  assert.match(slider, /min=\{0\}/);
  assert.match(slider, /max=\{30\}/);
  assert.match(slider, /valueSuffix="s"/);
}
console.log("All start-skip controls preserve fractional values and use quarter-second steps");
