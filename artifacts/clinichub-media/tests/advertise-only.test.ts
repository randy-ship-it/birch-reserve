import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADVERTISE_NICHES, advertiseNichesFromSaved, advertiseNote, isAdvertiseOnlyBlurb } from "../src/components/br/advertise-only.ts";

test("advertiseNote tags the lead as advertiser-only and lists niches", () => {
  const note = advertiseNote(["md_weight", "postpartum", "premium_recovery"]);
  assert.match(note, /Advertise only \(no supply\)/);
  assert.match(note, /display and native ads, priced by CPM or CPC/);
  assert.match(note, /private commerce network/);
  assert.match(note, /MD-referred weight management/);
  assert.match(note, /Postpartum/);
  assert.match(note, /Premium recovery buyers/);
  assert.match(note, /Interest only, no commitment, no payment/);
  assert.equal(isAdvertiseOnlyBlurb(note), true);
  assert.doesNotMatch(note, /exclusive/i);
  assert.doesNotMatch(note, /\bguarantee(?!d)/i);
  assert.doesNotMatch(note, /programmatic/i);
  assert.doesNotMatch(note, /\$49/);
  assert.doesNotMatch(note, /\bICA\b/);
});

test("advertiseNote with no chips still tags the path", () => {
  const note = advertiseNote([]);
  assert.match(note, /Advertise only \(no supply\)/);
  assert.match(note, /no niches selected yet/);
});

test("advertiseNichesFromSaved ignores unknown keys", () => {
  assert.deepEqual(advertiseNichesFromSaved(null), []);
  assert.deepEqual(advertiseNichesFromSaved(["sleep", "nope", "hormonal"]), ["sleep", "hormonal"]);
});

test("eight niche chips cover Randy's examples", () => {
  const labels = ADVERTISE_NICHES.map((c) => c.label).join(" | ");
  assert.match(labels, /MD-referred weight management/);
  assert.match(labels, /Postpartum/);
  assert.match(labels, /Hormonal health/);
  assert.match(labels, /Menopause/);
  assert.match(labels, /Sports injury recovery/);
  assert.match(labels, /Chronic pain/);
  assert.match(labels, /Sleep/);
  assert.match(labels, /Premium recovery buyers/);
  assert.equal(ADVERTISE_NICHES.length, 8);
});

test("default intake wires the first-step lane and keeps supplier cards on the supplier path", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "../src/components/br/intake-short-form.tsx"), "utf8");
  assert.match(src, /IntakeLanePicker/);
  assert.match(src, /AdvertiseOnlyPanel/);
  assert.match(src, /advertiseNote\(niches\)/);
  assert.match(src, /advertise \? \(\[\"kit\"\] as IntakeRole\[\]\)/);
  assert.match(src, /SupplyPartnerCards/);
  assert.match(src, /setR\(\{ supplier: true, hub: false, accelerate: false \}\)/);
});

test("hub planning defaults are mid-size and start on conservative Low", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(here, "../src/components/br/report-views.tsx"), "utf8");
  assert.match(src, /HUB_PLANNING_DEFAULTS = \{ orders: 50_000, visitors: 1_000_000, list: 250_000, level: "low"/);
  assert.match(src, /planningVisitors = \(orders: number\) => Math\.round\(Math\.max\(0, orders\) \* 20\)/);
  assert.match(src, /We start on Low, the conservative planning rates/);
});
