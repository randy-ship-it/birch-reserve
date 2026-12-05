/**
 * Audience search landing pages (Randy, Dec 5 2026). Server-rendered, no DB imports.
 *   GET /<slug>      page (see lib/seoLanding.ts)
 *   GET /<slug>.md   Markdown mirror for AI assistants
 */
import { Router, type IRouter } from "express";
import { aiRefBeaconScript } from "../lib/aiReferral";
import { PUBLIC_SITE_ORIGIN, publicSeoTags } from "../lib/publicSeo";
import { BUY_LOOK_HREF, BUY_PLACEMENT_HREF, LANDING_PAGES, LANDING_REVIEWED, quoteHref, type LandingPage } from "../lib/seoLanding";

const router: IRouter = Router();

const esc = (v: string): string => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const CSS = `*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}body{margin:0;background:#F9F8F6;color:#071A39;font:17px/1.6 "IBM Plex Sans",system-ui,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:0 24px}
header.top{border-bottom:1px solid #d8dccf;background:rgba(249,248,246,.96);position:sticky;top:0;z-index:3;backdrop-filter:blur(6px)}
header.top .wrap{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:60px}
.logo{font-weight:600;letter-spacing:.12em;font-size:.85rem;text-decoration:none;color:#071A39;white-space:nowrap}
nav.tn{display:flex;gap:20px;font-size:.9rem;align-items:center}nav.tn a{color:#071A39;text-decoration:none}nav.tn a:hover{text-decoration:underline}
h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:400;line-height:1.1;margin:0}
.hero{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);gap:56px;align-items:center;padding:56px 0 64px}
.eyebrow{display:inline-block;background:#C8F55A;color:#071A39;border-radius:999px;padding:4px 14px;font-weight:600;font-size:.78rem;letter-spacing:.04em}
h1{font-size:clamp(2.2rem,5.2vw,3.6rem);margin:18px 0 16px;letter-spacing:-.01em}
.lede{font-size:1.2rem;color:#24364f;max-width:34em;margin:0}
.cta{display:flex;flex-wrap:wrap;gap:12px;margin:28px 0 12px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:50px;padding:0 24px;border-radius:999px;background:#071A39;color:#F9F8F6;text-decoration:none;font-weight:600;font-size:.98rem;text-align:center}
.btn:hover{background:#0d2a57}.btn.line{background:transparent;color:#071A39;border:1.5px solid #071A39}.btn.line:hover{background:#071A39;color:#F9F8F6}
.btn.lime{background:#C8F55A;color:#071A39}.btn.lime:hover{background:#b9e84a}
.fine{font-size:.88rem;color:#4d5b6a;margin:0}
.phone{justify-self:center;width:100%;max-width:300px;border:9px solid #071A39;border-radius:38px;background:#fff;padding:14px;box-shadow:0 30px 60px -28px rgba(7,26,57,.45)}
.phone .bar{display:flex;justify-content:space-between;align-items:center;padding:4px 4px 12px;font-size:.78rem;font-weight:600}.phone .bar i{font-style:normal;font-weight:400;color:#4d5b6a;font-size:.7rem}
.slot{border-radius:14px;padding:13px 14px;margin-bottom:9px;font-size:.78rem;background:#F3F4EF;color:#4d5b6a}
.slot em{display:block;font-style:normal;height:6px;border-radius:4px;background:#dfe3d6;margin-top:8px;width:70%}.slot em+em{width:45%;margin-top:5px}
.slot.on{background:#C8F55A;color:#071A39;font-weight:600}.slot.on em{background:rgba(7,26,57,.22)}
.slot.dk{background:#071A39;color:#F9F8F6}.slot.dk em{background:rgba(249,248,246,.25)}
.cap{text-align:center;font-size:.78rem;color:#4d5b6a;margin:12px 0 0}
section.blk{padding:56px 0;border-top:1px solid #e3e6dc}
.kick{font-size:.74rem;letter-spacing:.16em;text-transform:uppercase;color:#4d5b6a;font-weight:600;margin:0 0 10px}
h2{font-size:clamp(1.7rem,3.8vw,2.4rem);margin:0 0 28px;max-width:20em}
.moments{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.mom{background:#071A39;color:#F9F8F6;border-radius:20px;padding:26px 24px}.mom b{display:block;font-family:Fraunces,Georgia,serif;font-weight:400;font-size:1.7rem;color:#C8F55A;margin-bottom:8px}.mom span{color:#dfe5ee;font-size:1rem}
.places{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.pl{background:#fff;border:1px solid #e1e4da;border-radius:20px;padding:20px 20px 22px}.pl .wf{height:54px;border-radius:10px;background:#F3F4EF;margin-bottom:16px;position:relative;overflow:hidden}.pl .wf:after{content:"";position:absolute;left:10px;right:10px;top:10px;height:14px;border-radius:5px;background:#C8F55A}.pl .wf:before{content:"";position:absolute;left:10px;width:55%;bottom:10px;height:6px;border-radius:4px;background:#dfe3d6}
.pl:nth-child(2) .wf:after{top:auto;bottom:10px;height:12px;left:10px;right:40%}.pl:nth-child(2) .wf:before{bottom:auto;top:10px}
.pl:nth-child(3) .wf:after{width:42%;right:auto;height:30px;top:12px}.pl:nth-child(3) .wf:before{left:auto;right:10px;width:35%;top:12px;bottom:auto;height:30px}
.pl:nth-child(4) .wf:after{left:10px;right:10px;top:auto;bottom:10px;height:14px}.pl:nth-child(4) .wf:before{top:10px;bottom:auto;width:35%}
.pl h3{font-size:1.2rem;margin-bottom:6px}.pl p{margin:0;color:#24364f;font-size:.95rem}
.chips{display:flex;flex-wrap:wrap;gap:10px;list-style:none;margin:0;padding:0}.chip{background:#fff;border:1px solid #cfd5c3;border-radius:999px;padding:10px 18px;font-weight:500}
.chip.no{background:transparent;border-style:dashed;color:#4d5b6a;font-weight:400}.sub{margin:28px 0 12px;font-size:.9rem;color:#4d5b6a;font-weight:600}
.buy{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.bc{background:#fff;border:1px solid #e1e4da;border-radius:22px;padding:28px 26px;display:flex;flex-direction:column;gap:6px}.bc.main{background:#071A39;color:#F9F8F6;border-color:#071A39}
.bc .pr{font-family:Fraunces,Georgia,serif;font-size:2.4rem;line-height:1}.bc.main .pr{color:#C8F55A}.bc h3{font-size:1.25rem}.bc p{margin:0 0 14px;color:#24364f}.bc.main p{color:#dfe5ee}.bc .btn{margin-top:auto}
.bc.main .btn{background:#C8F55A;color:#071A39}
details.q{background:#fff;border:1px solid #e1e4da;border-radius:16px;padding:2px 20px;margin:10px 0}details.q summary{cursor:pointer;font-weight:600;min-height:56px;display:flex;align-items:center;justify-content:space-between;gap:12px;list-style:none}details.q summary::-webkit-details-marker{display:none}details.q summary:after{content:"+";font-size:1.5rem;font-weight:400;line-height:1}details.q[open] summary:after{content:"\\2212"}
details.q p{margin:0 0 16px;color:#24364f}details.q ul{margin:0 0 16px;padding-left:1.2em;color:#24364f}details.q li{margin:.35em 0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:40px}
.rel{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.rel a{display:flex;align-items:flex-end;min-height:96px;background:#fff;border:1px solid #e1e4da;border-radius:18px;padding:16px 18px;color:#071A39;text-decoration:none;font-family:Fraunces,Georgia,serif;font-size:1.1rem;line-height:1.2}.rel a:hover{border-color:#071A39}
.note{background:#eef1e8;border-radius:14px;padding:14px 18px;font-size:.9rem;color:#24364f;margin:0}
footer{border-top:1px solid #d8dccf;padding:28px 0 104px;font-size:.9rem;color:#4d5b6a}footer a{color:#24364f}footer .lnk{display:flex;flex-wrap:wrap;gap:6px 18px;margin-bottom:10px}
.sticky{position:fixed;left:0;right:0;bottom:0;z-index:5;background:rgba(249,248,246,.97);border-top:1px solid #d8dccf;padding:10px 16px calc(10px + env(safe-area-inset-bottom));display:flex;gap:12px;align-items:center;justify-content:center}.sticky span{font-size:.88rem;color:#24364f}.sticky .btn{min-height:44px}
@media(max-width:900px){.hero{grid-template-columns:1fr;gap:36px;padding:36px 0 44px}.places{grid-template-columns:1fr 1fr}.rel{grid-template-columns:1fr 1fr}.buy{grid-template-columns:1fr}.moments{grid-template-columns:1fr}.two{grid-template-columns:1fr;gap:0}.two>div+div{margin-top:40px}}
@media(max-width:560px){.wrap{padding:0 18px}nav.tn{display:none}.places{grid-template-columns:1fr}.rel{grid-template-columns:1fr}.rel a{min-height:72px}.sticky span{display:none}.sticky .btn{flex:1}section.blk{padding:40px 0}h2{margin-bottom:22px}.phone{max-width:280px}.btn{width:100%}}`;

const CTA_TRACK = `<script>document.addEventListener("click",function(e){var a=e.target&&e.target.closest&&e.target.closest('a[data-cta]');if(!a)return;try{navigator.sendBeacon&&navigator.sendBeacon("/v1/ui-events",new Blob([JSON.stringify({event:"cta_open_reserve",path:(location.pathname||"/").slice(0,200)})],{type:"application/json"}))}catch(x){}},true)</script>`;

function renderPage(p: LandingPage): string {
  const path = `/${p.slug}`;
  const url = `${PUBLIC_SITE_ORIGIN}${path}`;
  const quote = quoteHref(p.slug);
  const slots = p.mockSlots.map((s, i) => `<div class="slot${i === 1 ? " on" : i === 2 ? " dk" : ""}">${i === 1 ? "Your placement" : esc(s)}${i === 1 ? "" : "<em></em><em></em>"}${i === 1 ? `<em></em>` : ""}</div>`).join("");
  const others = LANDING_PAGES.filter((x) => x.slug !== p.slug);
  const body = `<section class="hero"><div>
<span class="eyebrow">${esc(p.eyebrow)}</span>
<h1>${esc(p.h1)}</h1>
<p class="lede">${esc(p.lede)}</p>
<div class="cta"><a class="btn" data-cta="quote" href="${quote}">Request a quote</a><a class="btn line" data-cta="look" href="${BUY_LOOK_HREF}">Take a 7-day look · $190 CAD</a></div>
<p class="fine">Nothing runs until you approve an insertion order.</p>
</div>
<div><div class="phone" role="img" aria-label="Illustrative ${esc(p.mockHub.toLowerCase())} page with example placement areas"><div class="bar">${esc(p.mockHub)}<i>Example · Canada</i></div>${slots}</div><p class="cap">Illustrative layout. No brand creative.</p></div></section>

<section class="blk"><p class="kick">The moment</p><h2>Where your brand meets them</h2><div class="moments">${p.moments.map((m) => `<div class="mom"><b>${esc(m.k)}</b><span>${esc(m.v)}</span></div>`).join("")}</div></section>

<section class="blk"><p class="kick">Placements</p><h2>Four places your brand can sit</h2><div class="places">${p.placements.map((m) => `<div class="pl"><div class="wf"></div><h3>${esc(m.k)}</h3><p>${esc(m.v)}</p></div>`).join("")}</div></section>

<section class="blk"><p class="kick">Fit</p><h2>Brands that belong here</h2><ul class="chips" aria-label="Brands that fit">${p.fits.map((f) => `<li class="chip">${esc(f)}</li>`).join("")}</ul><p class="sub">What does not fit</p><ul class="chips" aria-label="What does not fit">${p.notFits.map((f) => `<li class="chip no">${esc(f)}</li>`).join("")}</ul></section>

<section class="blk" id="buy"><p class="kick">How buying works</p><h2>Start small, or ask for a plan</h2><div class="buy">
<div class="bc"><div class="pr">$190 <small style="font-size:1rem">CAD</small></div><h3>7-day look</h3><p>A short, small test in your category.</p><a class="btn line" data-cta="look" href="${BUY_LOOK_HREF}">Take a 7-day look</a></div>
<div class="bc main"><div class="pr">$490 <small style="font-size:1rem">CAD</small></div><h3>Category placement</h3><p>Your brand in the category, set on an insertion order.</p><a class="btn" data-cta="placement" href="${BUY_PLACEMENT_HREF}">Start a category placement</a></div>
<div class="bc"><div class="pr" style="font-size:1.9rem;padding:6px 0 3px">Quoted</div><h3>Agency block</h3><p>Larger plans are quoted on an insertion order.</p><a class="btn line" data-cta="quote" href="${quote}">Request a quote</a></div>
</div></section>

<section class="blk"><div class="two"><div><p class="kick">More detail</p><h2>The fine print, folded</h2>${p.details.map((d) => `<details class="q"><summary>${esc(d.q)}</summary><ul>${d.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul></details>`).join("")}</div>
<div><p class="kick">Questions</p><h2>Quick answers</h2>${p.faq.map((f) => `<details class="q"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("")}</div></div></section>

<section class="blk"><p class="kick">Keep reading</p><h2>Related</h2><div class="rel">${p.related.map((r) => `<a href="${esc(r.href)}">${esc(r.label)}</a>`).join("")}</div></section>

<section class="blk"><p class="note">Health Canada and Competition Act rules apply to every placement. No prescription-drug promotion. Reporting is aggregate only. Outcomes are not promised. Nothing here is legal advice. Last reviewed ${LANDING_REVIEWED}.</p></section>`;

  const offers = [
    { "@type": "Offer", name: "7-day look", price: "190", priceCurrency: "CAD", url: `${PUBLIC_SITE_ORIGIN}${BUY_LOOK_HREF.split("#")[0]}` },
    { "@type": "Offer", name: "Category placement", price: "490", priceCurrency: "CAD", url: `${PUBLIC_SITE_ORIGIN}${BUY_PLACEMENT_HREF.split("#")[0]}` },
  ];
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#page`, url, name: p.title, headline: p.h1, description: p.description, inLanguage: "en-CA", dateModified: "2026-12-05", isPartOf: { "@type": "WebSite", name: "Birch Reserve", url: `${PUBLIC_SITE_ORIGIN}/` }, about: { "@id": `${url}#service` } },
      { "@type": "Service", "@id": `${url}#service`, name: p.h1, serviceType: `Advertising: ${p.eyebrow}`, description: p.description, areaServed: { "@type": "Country", name: "Canada" }, provider: { "@type": "Organization", name: "Birch Reserve", url: `${PUBLIC_SITE_ORIGIN}/` }, offers },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Birch Reserve", item: `${PUBLIC_SITE_ORIGIN}/` },
        { "@type": "ListItem", position: 2, name: "Advertiser guides", item: `${PUBLIC_SITE_ORIGIN}/advertiser-guides` },
        { "@type": "ListItem", position: 3, name: p.eyebrow, item: url },
      ] },
      { "@type": "FAQPage", mainEntity: p.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  };
  return `<!doctype html>
<html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title><meta name="description" content="${esc(p.description)}">
<meta name="robots" content="index,follow">
${publicSeoTags(path, p.title, p.description)}
<meta property="og:type" content="website"><meta property="og:site_name" content="Birch Reserve"><meta property="og:locale" content="en_CA">
<link rel="alternate" type="text/markdown" href="${url}.md">
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=birch-reserve-3">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(ld).replaceAll("<", "\\u003c")}</script>
</head><body>
<header class="top"><div class="wrap"><a class="logo" href="/">BIRCH RESERVE</a><nav class="tn" aria-label="Main"><a href="/advertiser-guides">Guides</a><a href="/media-kit">Media kit</a><a class="btn" style="min-height:40px;padding:0 18px;color:#F9F8F6" data-cta="quote" href="${quote}">Request a quote</a></nav></div></header>
<main class="wrap">${body}</main>
<footer><div class="wrap"><div class="lnk">${others.map((o) => `<a href="/${o.slug}">${esc(o.eyebrow)}</a>`).join("")}<a href="/advertiser-guides">All advertiser guides</a></div>Birch Reserve · Toronto, Ontario · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></div></footer>
<div class="sticky"><span>Nothing runs until you approve the insertion order.</span><a class="btn lime" data-cta="quote" href="${quote}">Request a quote</a></div>
${CTA_TRACK}${aiRefBeaconScript()}
</body></html>`;
}

export function renderLandingMarkdown(p: LandingPage): string {
  const out = [`# ${p.h1}`, "", `> ${p.description}`, "", p.lede, "", "## The moment", ...p.moments.map((m) => `- **${m.k}:** ${m.v}`), "", "## Placements", ...p.placements.map((m) => `- **${m.k}:** ${m.v}`), "", "## Brands that fit", ...p.fits.map((f) => `- ${f}`), "", "## What does not fit", ...p.notFits.map((f) => `- ${f}`), ""];
  for (const d of p.details) out.push(`## ${d.q}`, ...d.bullets.map((b) => `- ${b}`), "");
  out.push("## Questions", "", ...p.faq.flatMap((f) => [`### ${f.q}`, "", f.a, ""]));
  out.push("## How buying works", `- 7-day look, $190 CAD: ${PUBLIC_SITE_ORIGIN}${BUY_LOOK_HREF}`, `- Category placement, $490 CAD: ${PUBLIC_SITE_ORIGIN}${BUY_PLACEMENT_HREF}`, `- Larger plans, request a quote: ${PUBLIC_SITE_ORIGIN}${quoteHref(p.slug)}`, "", `HTML version: ${PUBLIC_SITE_ORIGIN}/${p.slug}`, "");
  return out.join("\n");
}

export { renderPage as renderLandingPage };

for (const p of LANDING_PAGES) {
  router.get([`/${p.slug}`, `/${p.slug}/`], (_req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    res.type("html").send(renderPage(p));
  });
  router.get(`/${p.slug}.md`, (_req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    res.set("X-Robots-Tag", "index, follow");
    res.type("text/markdown; charset=utf-8").send(renderLandingMarkdown(p));
  });
}

export default router;
