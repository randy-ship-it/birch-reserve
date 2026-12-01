import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SUPPLY, interestsNote, supplyFromSaved, type SupplyPartnerValue } from "../src/components/br/supply-partner.ts";

test("default path is Distribution Maxed with no interests and no own-site flag", () => {
  assert.equal(DEFAULT_SUPPLY.path, "maxed");
  assert.deepEqual(DEFAULT_SUPPLY.interests, []);
  assert.equal(DEFAULT_SUPPLY.perfOwnSite, false);
});

test("interestsNote is non-committal and names the chosen path", () => {
  const only = interestsNote({ path: "only", interests: [], perfOwnSite: false });
  assert.match(only, /Supply Partner Only/);
  assert.doesNotMatch(only, /Distribution Maxed/);
  assert.match(only, /no extras selected/);
  assert.match(only, /non-committal, no commitment, no payment/);

  const maxed: SupplyPartnerValue = { path: "maxed", interests: ["hub", "display"], perfOwnSite: false };
  const note = interestsNote(maxed);
  assert.match(note, /Supply Partner · Distribution Maxed/);
  assert.match(note, /Activate your own hub \(\$0\)/);
  assert.match(note, /Display exposure \(CPM \/ CPC\)/);
  assert.doesNotMatch(note, /own website/);
});

test("own-site interest is a notes line, not a silent enrolment flag in the note wording", () => {
  const note = interestsNote({ path: "maxed", interests: ["talk"], perfOwnSite: true });
  assert.match(note, /putting offers on their own website/);
  assert.match(note, /Not sure yet, talk to me/);
});

test("supplyFromSaved ignores unknown chip keys and defaults path to maxed", () => {
  assert.equal(supplyFromSaved(null), null);
  const v = supplyFromSaved({ path: "only", interests: ["hub", "nope", "talk"], perfOwnSite: 1 });
  assert.deepEqual(v, { path: "only", interests: ["hub", "talk"], perfOwnSite: true });
  const loose = supplyFromSaved({ interests: "hub" });
  assert.deepEqual(loose, { path: "maxed", interests: [], perfOwnSite: false });
});

test("default intake form keeps roles supplier-only and records interest in notes", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "../src/components/br/intake-short-form.tsx"), "utf8");
  assert.match(src, /SupplyPartnerCards/);
  assert.match(src, /interestsNote\(supply\)/);
  assert.match(src, /setR\(\{ supplier: true, hub: false, accelerate: false \}\)/);
  assert.doesNotMatch(src, /data-testid="intake-program"/);
  assert.doesNotMatch(src, /Both boxes are on \(most brands are both\)/);
  assert.doesNotMatch(src, /Clinic layer program/);
});
