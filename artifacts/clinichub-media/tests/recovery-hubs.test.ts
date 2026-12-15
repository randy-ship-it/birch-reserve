import { test } from "node:test";
import assert from "node:assert/strict";
import { OTHER_CATEGORIES_SOON, RECOVERY_HUBS, RECOVERY_HUBS_HEADING, RECOVERY_HUBS_SUBLINE } from "../src/components/br/recovery-hubs.ts";

const text = JSON.stringify(RECOVERY_HUBS) + RECOVERY_HUBS_HEADING + RECOVERY_HUBS_SUBLINE + OTHER_CATEGORIES_SOON;

test("only real live hubs, each linking to its live page on scalehealth.ca", () => {
  assert.deepEqual(RECOVERY_HUBS.map((h) => h.key), ["dr-ho", "sole", "calm-joints"]);
  for (const h of RECOVERY_HUBS) {
    assert.match(h.url, /^https:\/\/www\.scalehealth\.ca\/[a-z0-9-]+$/, h.key);
    assert.match(h.img, /^\/hub-gallery\/thumbs\/.+\.webp$/);
    assert.ok(h.line.trim().length > 0);
  }
});

test("Dima-lates is not shown on /intake", () => {
  assert.doesNotMatch(text, /dima/i);
});

test("no invented example brands remain", () => {
  assert.doesNotMatch(text, /Hollowbrook|Crumbfield|Loopstride|Duskwell|Plumbline|invented|illustration/i);
});

test("copy", () => {
  assert.equal(RECOVERY_HUBS_HEADING, "Recovery hubs, live now");
  assert.equal(OTHER_CATEGORIES_SOON, "Other categories are coming soon.");
});

test("copy rules: no marketplace, Align, Clairvoyant, CIM, API, money talk, em dashes or counts", () => {
  assert.doesNotMatch(text, /marketplace|align|clairvoyant|\bCIM\b|\bapi\b|profit|margin|\bGP\b|revenue|split|randy|replit/i);
  assert.doesNotMatch(text, /\u2014|\u2013/);
  assert.doesNotMatch(text, /\b\d[\d,]*\+?\s*(locations?|stores?|shops?|partners?|clinics?)\b/i);
});
