// Helper of tests/test_value_chain.py: the "browser" part of the value chain, with the page's real code.
// Reads a field in compact format (.bin, as on the static site), decodes it with unpackField, reads the points with
// valueAt (the cell, "Celle nette") and interpAt (the smooth view) and draws the colour image with wmRenderPixels
// (render.js), with sharp cells and smooth.
//
// Usage: node tests/helpers/value_chain.mjs <request.json>
//   request: { bin, decimals, scale, points: [{ lat, lon }], pixels: [[x, y]], centres: [[lat, lon]] }
// Response (stdout): { grid, W, H, upscale, values: [number|null], texts: [string], interp: [number|null],
//   rgba: [[r, g, b, a]] (sharp), rgbaSmooth: [[r, g, b, a]], centres: [number|null] (interpAt at `centres`) }
import { readFileSync } from "node:fs";
import vm from "node:vm";

const req = JSON.parse(readFileSync(process.argv[2], "utf8"));
const app = readFileSync(new URL("../../static/app.js", import.meta.url), "utf8");
const render = readFileSync(new URL("../../static/render.js", import.meta.url), "utf8");
const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

const ctx = vm.createContext({ TextDecoder, F32: new WeakMap() });
vm.runInContext(
  slice("  function unpackField(buf) {", "  function getIntervalStatic(") +
    slice("  function valueAt(f, lat, lon) {", "  function loadPlaces() {") +
    "\nglobalThis.api = { unpackField, valueAt, interpAt };",
  ctx,
);
vm.runInContext(render, ctx); // defines wmRenderPixels on the context (as a plain script)

const buf = readFileSync(req.bin);
const f = ctx.api.unpackField(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const values = req.points.map((p) => ctx.api.valueAt(f, p.lat, p.lon));
// tooltip text, like showProbe: value with the field's decimals
const texts = values.map((v) => (v == null ? null : v.toFixed(req.decimals)));
// places and tooltip with the smooth colours (mapValueAt without "Celle nette"): interpolated like the image
const interp = req.points.map((p) => ctx.api.interpAt(f, p.lat, p.lon));

// image like fieldImage, with "sharp cells": each pixel takes the nearest cell, without smoothing
const { nx, ny, lat0, lon0, dlat, dlon } = f.grid;
const upscale = Math.max(2, Math.ceil(1100 / nx));
const image = (crisp) =>
  ctx.wmRenderPixels({
    values: Float32Array.from(f.values, (v) => v ?? NaN),
    nx, ny, lat0, lon0, dlat, dlon,
    scale: req.scale,
    crisp,
    upscale,
    smooth: 0,
  });
const colours = ({ W, pixels }) => {
  const bytes = new Uint8Array(pixels.buffer);
  return req.pixels.map(([x, y]) => {
    const i = 4 * (y * W + x);
    return [bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]];
  });
};
const sharp = image(true);
const { W, H } = sharp;
const rgba = colours(sharp);
// the smooth image (default view), for the interpolated values
const rgbaSmooth = colours(image(false));
// interpolated value at the centre of each pixel, to compare with the colour of the smooth image
const centres = (req.centres || []).map(([lat, lon]) => ctx.api.interpAt(f, lat, lon));

process.stdout.write(
  JSON.stringify({ grid: f.grid, W, H, upscale, values, texts, interp, rgba, rgbaSmooth, centres }),
);
