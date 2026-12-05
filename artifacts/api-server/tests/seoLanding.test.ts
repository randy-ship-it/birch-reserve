import test from "node:test";
import assert from "node:assert/strict";
import { renderLandingPage, renderLandingMarkdown } from "../src/routes/seoLanding";
import { renderGuidesIndex } from "../src/routes/advertiserGuides";
import { LANDING_PAGES } from "../src/lib/seoLanding";
import { PUBLIC_SITEMAP_PATHS } from "../src/lib/publicSeo";

// Visible copy only: strip scripts, styles and tags, then check words. Hrefs (sku=reserve-490) are not copy.
const copy = (html: string) => html.replace(/Birch Reserve/gi, "Birch").replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ");
const BANNED = [/\bexclusive/i, /\block(ed|s|ing)?\b/i, /\breserve(d|s)?\b(?! ?-?\d)/i, /25% below/i, /guarantee/i, /marketplace|\bgig\b|on-demand/i, /\bAlign\b/, /Clairvoyant/i, /\bAlset\b/i, /80 locations/i, /MedVibe/i, /\bFriday\b/, /pier ?39/i, /Ankita/i, /Kalaya/i, /Integrity Fitness/i, /Silver Birch|SBG|RDGDH/i, /—/, /–/, /1,900|\$1K|\$10K/, /DR-HO|Jill Health|Jack Health|Bird ?& ?Be|SOLE|Roll Recovery/i];

test("five landing pages: unique title, description, canonical, H1, schema, OG", () => {
  assert.equal(LANDING_PAGES.length, 5);
  for (const key of ["title", "description", "h1"] as const) assert.equal(new Set(LANDING_PAGES.map((p) => p[key])).size, 5);
  for (const p of LANDING_PAGES) {
    const html = renderLandingPage(p);
    assert.match(html, new RegExp(`<link rel="canonical" href="https://birchreserve\\.net/${p.slug}" />`));
    assert.match(html, /<meta property="og:title"/);
    assert.match(html, /<meta property="og:image"/);
    assert.equal((html.match(/<h1>/g) ?? []).length, 1);
    assert.match(html, /"@type":"FAQPage"/);
    assert.match(html, /"@type":"Service"/);
    assert.match(html, /"@type":"BreadcrumbList"/);
    assert.ok(p.description.length <= 160, `${p.slug} description length`);
  }
});

test("CTAs only go to /intake or the two card buys", () => {
  for (const p of LANDING_PAGES) {
    const html = renderLandingPage(p);
    const ctas = [...html.matchAll(/data-cta="[a-z]+" href="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(ctas.length >= 4);
    for (const h of ctas) assert.match(h, /^(\/intake\?ref=seo_[a-z_]+|\/buycalc\?sku=(hold-190|reserve-490)#reserve)$/);
  }
});

test("banned words and em dashes are absent from copy, HTML and Markdown", () => {
  for (const p of LANDING_PAGES) {
    for (const [label, text] of [["html", copy(renderLandingPage(p))], ["md", renderLandingMarkdown(p).replace(/Birch Reserve/gi, "Birch").replace(/https?:\/\/\S+/g, "")]] as const) {
      for (const re of BANNED) assert.doesNotMatch(text, re, `${p.slug} ${label} ${re}`);
    }
  }
});

test("pages are in the sitemap and linked from the guides index", () => {
  const index = renderGuidesIndex();
  for (const p of LANDING_PAGES) {
    assert.ok((PUBLIC_SITEMAP_PATHS as readonly string[]).includes(`/${p.slug}`), p.slug);
    assert.match(index, new RegExp(`href="/${p.slug}"`));
  }
});

test("every page has a non-empty fit list and every fit renders as a chip", () => {
  for (const p of LANDING_PAGES) {
    assert.ok(Array.isArray(p.fits) && p.fits.length >= 3, `${p.slug} fits`);
    assert.ok(p.fits.every((f) => f.trim().length > 0), `${p.slug} blank fit`);
    const html = renderLandingPage(p);
    const list = html.match(/<ul class="chips" aria-label="Brands that fit">([\s\S]*?)<\/ul>/);
    assert.ok(list, `${p.slug} fit list rendered`);
    const chips = [...list[1].matchAll(/<li class="chip">([^<]+)<\/li>/g)].map((m) => m[1]);
    assert.equal(chips.length, p.fits.length, `${p.slug} chip count`);
    assert.ok(p.notFits.length > 0, `${p.slug} notFits`);
  }
});
