import { test } from "node:test";
import assert from "node:assert/strict";
import { MORE_LAUNCHING_INTAKE, RETAIL_LAYER_EXAMPLES } from "../src/components/br/retail-layer-examples.ts";

const text = JSON.stringify(RETAIL_LAYER_EXAMPLES) + MORE_LAUNCHING_INTAKE;

test("five named example brand layers, each fully populated", () => {
  assert.equal(RETAIL_LAYER_EXAMPLES.length, 5);
  assert.equal(new Set(RETAIL_LAYER_EXAMPLES.map((e) => e.name)).size, 5);
  assert.equal(new Set(RETAIL_LAYER_EXAMPLES.map((e) => e.brand)).size, 5);
  for (const e of RETAIL_LAYER_EXAMPLES) {
    assert.match(e.name, / · /, `${e.key} is named as a retail spot, then the layer`);
    assert.doesNotMatch(e.name, /#\d|layer/i);
    for (const k of ["brand", "line", "offer", "cta", "color"] as const) assert.ok(e[k].trim().length > 0, `${e.key}.${k}`);
    assert.match(e.color, /^#[0-9a-f]{6}$/i);
  }
});

test("closing line is exact", () => {
  assert.equal(MORE_LAUNCHING_INTAKE, "And more launching soon.");
});

test("copy rules: no clinics, marketplace, Align, Clairvoyant, CIM, API, profit or margin talk, em dashes or counts", () => {
  assert.doesNotMatch(text, /clinic/i);
  assert.doesNotMatch(text, /marketplace|align|clairvoyant|\bCIM\b|\bapi\b|profit|margin|\bGP\b|revenue|split|randy|replit/i);
  assert.doesNotMatch(text, /\u2014|\u2013/);
  assert.doesNotMatch(text, /\b\d[\d,]*\+?\s*(locations?|stores?|shops?|partners?)\b/i);
});
