import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(
  new URL("../static/app.js", import.meta.url),
  "utf8",
);
const context = vm.createContext({});
vm.runInContext(
  `${source.slice(
    source.indexOf("  function soundingIndices("),
    source.indexOf("  function drawSkewT("),
  )}\nglobalThis.soundingIndices = soundingIndices;`,
  context,
);
/** Freezing level of a profile given as [height, temperature] pairs. */
const zero = (...profile) =>
  context.soundingIndices(profile.map(([z, t]) => [900, z, t, null])).zero;

test("sounding freezing level: single crossing, interpolated", () => {
  assert.equal(zero([100, 10], [1000, 5], [2000, -5], [3000, -10]), 1500);
});

test("sounding freezing level: with an inversion the highest crossing counts", () => {
  // above zero at the ground, below in the cold layer, above again in the warm one
  assert.equal(
    zero([100, 1], [300, -1], [800, -2], [1200, 4], [2000, 4], [2800, -4]),
    2400,
  );
  // frost at the ground under a warm layer
  assert.equal(zero([100, -3], [600, 2], [1000, 2], [1400, -2]), 1200);
});

test("sounding freezing level: all below zero is the ground, never below zero is missing", () => {
  assert.equal(zero([100, -1], [1000, -5]), 100);
  assert.equal(zero([100, 10], [1000, 5]), null);
});
