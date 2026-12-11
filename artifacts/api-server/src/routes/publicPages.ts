import {
  db,
  editorialArticleSourcesTable,
  editorialArticlesTable,
  editorialSourcesTable,
  FOLDED_INSIGHT_TARGET_SLUG,
  PUBLIC_INSIGHT_ARTICLES,
  isFoldedPublicInsight,
  isRetractedPublicInsight,
  rewriteAlignNetworkCopy,
  rewriteExclusiveInsightCopy,
} from "@workspace/db";
import { SPEND_DOWN_TERM } from "../lib/inventoryPlan";
import { and, asc, eq, inArray, lte } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { logger } from "../lib/logger";
import { autolinkPlainUrl, publicSeoTags } from "../lib/publicSeo";

const router: IRouter = Router();

const SELLER = "Silver Birch Growth Inc. · Toronto, Ontario";

type PublicCitation = {
  label: string;
  url: string;
  title: string;
  publisher: string;
};

type PublicArticle = {
  slug: string;
  title: string;
  authorName: string;
  topic: string;
  summary: string;
  body: string;
  publishedAt: Date | null;
  citations: PublicCitation[];
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function inline(text: string): string {
  return text
    .split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+)/g)
    .map((part) => {
      const linked = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
      if (linked) {
        return `<a href="${escapeHtml(linked[2] ?? "")}">${escapeHtml(linked[1] ?? "")}</a>`;
      }
      if (/^https?:\/\//.test(part)) {
        return autolinkPlainUrl(part);
      }
      return escapeHtml(part);
    })
    .join("");
}

function renderMarkdown(markdown: string): string {
  const html: string[] = [];
  const paragraph: string[] = [];
  let list: "ol" | "ul" | null = null;

  const closeList = () => {
    if (!list) return;
    html.push(list === "ol" ? "</ol>" : "</ul>");
    list = null;
  };
  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    html.push(`<p>${inline(paragraph.join(" "))}</p>`);
    paragraph.length = 0;
  };

  for (const line of markdown.replaceAll("\r\n", "\n").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      closeList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1]?.length ?? 1;
      html.push(`<h${level}>${inline(heading[2] ?? "")}</h${level}>`);
      continue;
    }
    const ordered = /^\d+\.\s+(.+)$/.exec(trimmed);
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ordered || bullet) {
      flushParagraph();
      const kind = ordered ? "ol" : "ul";
      if (list !== kind) {
        closeList();
        list = kind;
        html.push(kind === "ol" ? "<ol>" : "<ul>");
      }
      html.push(`<li>${inline((ordered ?? bullet)?.[1] ?? "")}</li>`);
      continue;
    }
    closeList();
    paragraph.push(trimmed);
  }
  flushParagraph();
  closeList();
  return html.join("");
}

function documentPage(title: string, description: string, body: string, path: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">
${publicSeoTags(path, title, description)}
<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=birch-reserve-3">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;background:#F9F8F6;color:#071A39;font:16px/1.6 "IBM Plex Sans",sans-serif}
header,main,footer{max-width:760px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;gap:16px;align-items:baseline;border-bottom:1px solid #ccd2d8}
h1,h2,h3{font-family:Fraunces,serif;font-weight:400;line-height:1.15}h1{font-size:clamp(2.2rem,6vw,3.4rem);margin:.4em 0}
a{color:#071A39}nav{display:flex;flex-wrap:wrap;gap:12px;font-size:.9rem}.fine{color:#4d5b6a;font-size:.9rem}
</style></head><body>
<header><a href="/"><strong>BIRCH RESERVE</strong></a><nav><a href="/insights">Insights</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/sample-io">Sample IO</a></nav></header>
<main>${body}</main>
<footer class="fine">${escapeHtml(SELLER)} · <a href="mailto:randy@scalehealth.ca">Email sales</a></footer>
</body></html>`;
}

function sendPage(res: { type: (value: string) => { send: (body: string) => void }; set: (name: string, value: string) => void }, html: string): void {
  res.set("Cache-Control", "private, no-cache");
  res.type("html").send(html);
}

const TERMS_HTML = documentPage(
  "Terms of sale — Birch Reserve",
  "Terms of sale for Birch Reserve hold-190 and reserve-490. Larger agency blocks and sponsorship are quoted on an insertion order.",
  `<h1>Terms of sale</h1>
<p class="fine">${escapeHtml(SELLER)}</p>
<p>Birch Reserve is operated by Silver Birch Growth Inc. Public prices are $190 CAD or $133 USD (<strong>hold-190</strong>, a 7-day category look that does not lock a category), $490 CAD or $344 USD (<strong>reserve-490</strong>, a shared self-serve category placement; it does not lock the category). Larger agency blocks are quoted on an insertion order. CAD is the base price for the 7-day look and the category placement; the USD prices are fixed at the Bank of Canada USD/CAD rate of 1.4247 (Nov 27 2026), rounded to whole dollars. The currency you see at checkout is the currency you are charged.</p>
<p>hold-190 is a 100% credit if the buyer converts within 7 days. Otherwise it is a cash refund. It does not lock a category. reserve-490 is 100% display credit, fully refundable until 14 days before the launch date written in your insertion order. To cancel, reply to your confirmation email. We refund the full amount to the original card. After that date the credit is not refundable but stays usable for 12 months after payment. A cash refund is also available if no approved surface is named within 60 days of payment.</p>
<p>Payment is a reservation credit, not a live flight and not an impression guarantee. Nothing runs until an insertion order names the surface. After that order, cancellation and makegood follow IAB. The public sample is <a href="/sample-io">/sample-io</a>.</p>
<p>8 brand categories across clinic layers, not eight websites. reserve-490 is a shared self-serve category placement; it does not lock the category. More than one brand can reserve in a category. A category to yourself comes with a premium slot ($25,000 to $1.5M USD, set on an insertion order). Reporting is aggregate only. No PHI. No clinical pixels.</p>
<h2 id="sponsorship-packs">Sponsorship</h2>
<p id="carry-over">Sponsorship is quoted as an agency block on an insertion order and is not sold by card. A sponsorship pack bought before this change keeps the terms shown at its checkout and in its insertion order, including its bonus credit, carry-over and refund terms.</p>
<p id="spend-down"><strong>Spend-down.</strong> ${escapeHtml(SPEND_DOWN_TERM)}</p>
<p id="exclusive"><strong>Earlier placements.</strong> A placement bought before December 4, 2026 keeps the terms shown at its checkout and in its insertion order.</p>
<p>Checkout is Stripe-hosted. Silver Birch Growth Inc. does not store full card numbers. Questions: <a href="mailto:randy@scalehealth.ca">Email sales</a>.</p>
<p><a href="/privacy">Privacy</a></p>`,
  "/terms",
);

const PRIVACY_HTML = documentPage(
  "Privacy — Birch Reserve",
  "Draft privacy note for Birch Reserve reservations. Final terms for any purchase are in your insertion order.",
  `<h1>Privacy</h1>
<p class="fine">${escapeHtml(SELLER)}</p>
<p>Draft. This page describes what Birch Reserve collects to sell the public $190 CAD 7-day look and the $490 CAD category placement, and quoted agency blocks. Final terms for any purchase are in your insertion order.</p>
<p>Reservation checkout collects the brand legal name, work email, optional website, format preference, and an idempotency key so a repeated request does not open a second hold. Stripe hosts the card form. Silver Birch Growth Inc. receives payment status from Stripe and does not store full card numbers on its servers.</p>
<p>Birch Reserve does not collect protected health information, clinical pixels, or patient-level reporting. Birch Guide does not collect patient or PHI data. Placement reporting, when an insertion order later authorizes a flight, is aggregate only.</p>
<h2 id="ads">Ad delivery, the conversion pixel and storage on your device</h2>
<p>When a Birch Reserve placement shows inside a clinic layer, our ad script counts a viewable impression (half the ad on screen for one second) and a click through our link. To cap how often one browser sees the same ad, the script keeps a random id in that clinic layer site's own browser storage (localStorage, not a cookie). We hash it on our side with a salt that changes every day and never store the raw id. We do not collect names, emails, IP addresses or health information through the ad script, and we do not use cross-site cookies.</p>
<p>A brand can add our conversion pixel to its own order confirmation page. The pixel sends only the click id our ad link added to the landing URL, the order value and currency, and an order reference that we hash and use only to drop duplicates. Brands receive aggregate counts only (viewable impressions, clicks, conversions, spend), never visitor-level data. The pixel is never placed on clinical or patient pages.</p>
<p>If your browser sends Do Not Track or Global Privacy Control, the ad script creates no id and keeps no view history, and the pixel sends nothing. You can also clear the clinic layer site's storage at any time. The ad dashboard at /account and the admin console use a sign-in cookie that is strictly necessary for signing in.</p>
<p>Card statements show BIRCHRSV* followed by a short label (for example BIRCHRSV* RESERVE). The seller is Silver Birch Growth Inc. Contact <a href="mailto:randy@scalehealth.ca">randy@scalehealth.ca</a> to ask for a copy of reservation details or to correct a brand name or email on an unpaid hold.</p>
<p><a href="/terms">Terms of sale</a></p>`,
  "/privacy",
);

const SAMPLE_IO_HTML = documentPage(
  "Sample insertion order — Birch Reserve",
  "Example insertion order and media plan for a $50,000 CAD agency block. Every figure is an example.",
  `<p class="fine">Sample buy · agency partnership · EXAMPLE · illustrative data only</p>
<h1>A $50,000 block, planned end to end.</h1>
<p>An example insertion order and media plan for an agency placing an enterprise block inside Scale Health clinic layers through Birch Reserve. Agency blocks start at a $25,000 CAD minimum, then $50,000 committed and $100,000+ multi-brand blocks, with 15% agency commission included. This example is the $50,000 committed block, for a fictional brand. It is not a flight, a receipt or a record of delivered media.</p>
<h2>Insertion order summary (example)</h2>
<dl>
<div><dt><strong>IO number</strong></dt><dd>BR-IO-EX-50K</dd></div>
<div><dt><strong>Advertiser</strong></dt><dd>Example Recovery Co. (fictional)</dd></div>
<div><dt><strong>Agency</strong></dt><dd>[Agency name] · [Media lead]</dd></div>
<div><dt><strong>Block</strong></dt><dd>$50,000 CAD enterprise block</dd></div>
<div><dt><strong>Categories</strong></dt><dd>Recovery · Sleep (shared)</dd></div>
<div><dt><strong>Flight</strong></dt><dd>Feb 1 – Apr 25, 2027 · 12 weeks</dd></div>
<div><dt><strong>Markets</strong></dt><dd>ON · BC · AB · QC</dd></div>
<div><dt><strong>Cost build (example)</strong></dt><dd>Recovery $39,750 · Sleep $10,250 · Gross $50,000 · Agency commission 15% ($7,500) · Net payable $42,500, CAD before tax</dd></div>
<div><dt><strong>Planned views (modelled)</strong></dt><dd>1,675,733 across seven lines and four clinic layers</dd></div>
</dl>
<p>Request access, receive the insertion order, approve it, then it runs. <a href="/intake?ref=sample_io_agency_block">Request access</a> · <a href="/pilot/birch-reserve-sample-io-media-plan.pdf">Sample IO and media plan (PDF, example data)</a> · <a href="/pilot/birch-reserve-sample-campaign-report.pdf">Example campaign report (PDF, example data)</a> · <a href="/pilot/birch-reserve-pilot-buy-25k.pdf">Example $25K minimum block (PDF)</a> · <a href="/pilot/birch-reserve-pilot-buy-50k.pdf">Example $50K committed block (PDF)</a> · <a href="/examples/Birch-Reserve-Placement-Menu-EXAMPLE.pdf">Placement menu (PDF, example)</a></p>
<p class="fine">Two trims. This page is the agency partnership trim. A separate self-serve trim is paid by card, for brands spending under $1,000: the 7-day look ($190 CAD) and the category placement ($490 CAD). Every figure on this page is an example for illustration, not a record of delivered media, reach or results.</p>
<p><a href="/terms">Terms of sale</a></p>`,
  "/sample-io",
);

function seedArticles(): PublicArticle[] {
  return PUBLIC_INSIGHT_ARTICLES.map((article) => ({
    slug: article.slug,
    title: rewriteExclusiveInsightCopy(article.title),
    authorName: article.authorName,
    topic: article.topic,
    summary: rewriteExclusiveInsightCopy(article.summary),
    body: rewriteExclusiveInsightCopy(article.body),
    publishedAt: article.publishedAt,
    citations: [],
  }));
}

async function listReadableArticles(): Promise<PublicArticle[]> {
  const seeded = seedArticles();
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: editorialArticlesTable.id,
        slug: editorialArticlesTable.slug,
        title: editorialArticlesTable.title,
        authorName: editorialArticlesTable.authorName,
        topic: editorialArticlesTable.topic,
        summary: editorialArticlesTable.summary,
        body: editorialArticlesTable.body,
        publishedAt: editorialArticlesTable.publishedAt,
      })
      .from(editorialArticlesTable)
      .where(and(eq(editorialArticlesTable.status, "published"), lte(editorialArticlesTable.publishedAt, now)))
      .orderBy(asc(editorialArticlesTable.publishedAt));
    const ids = rows.map((row) => row.id);
    let citationRows: {
      articleId: string;
      citationLabel: string;
      canonicalUrl: string;
      publisher: string;
      title: string;
    }[] = [];
    if (ids.length) {
      try {
        citationRows = await db
          .select({
            articleId: editorialArticleSourcesTable.articleId,
            citationLabel: editorialArticleSourcesTable.citationLabel,
            canonicalUrl: editorialSourcesTable.canonicalUrl,
            publisher: editorialSourcesTable.publisher,
            title: editorialSourcesTable.title,
          })
          .from(editorialArticleSourcesTable)
          .innerJoin(editorialSourcesTable, eq(editorialArticleSourcesTable.sourceId, editorialSourcesTable.id))
          .where(inArray(editorialArticleSourcesTable.articleId, ids));
      } catch (error) {
        logger.warn({ err: error }, "Public insights HTML omitted citations");
      }
    }
    const bySlug = new Map(rows.map((row) => [row.slug, {
      slug: row.slug,
      title: rewriteExclusiveInsightCopy(row.title),
      authorName: row.authorName,
      topic: row.topic,
      summary: rewriteExclusiveInsightCopy(row.summary),
      body: rewriteExclusiveInsightCopy(rewriteAlignNetworkCopy(row.body)),
      publishedAt: row.publishedAt,
      citations: citationRows
        .filter((citation) => citation.articleId === row.id)
        .map((citation) => ({
          label: citation.citationLabel,
          url: citation.canonicalUrl,
          title: citation.title,
          publisher: citation.publisher,
        })),
    }]));
    for (const article of seeded) {
      if (isRetractedPublicInsight(article.slug)) continue;
      if (!bySlug.has(article.slug)) bySlug.set(article.slug, article);
    }
    return [...bySlug.values()]
      .filter((article) => !isRetractedPublicInsight(article.slug))
      .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)); // newest first (Randy, Nov 23 2026)
  } catch (error) {
    logger.warn({ err: error }, "Public insights HTML fell back to seeded articles");
    return seeded.filter((article) => !isRetractedPublicInsight(article.slug)).sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  }
}

function insightsIndexHtml(articles: PublicArticle[]): string {
  const cards = articles
    .map((article) => {
      const when = article.publishedAt
        ? article.publishedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
        : "";
      return `<article><p class="fine">${escapeHtml(article.topic)}${when ? ` · ${escapeHtml(when)}` : ""}</p><h2><a href="/insights/${encodeURIComponent(article.slug)}">${escapeHtml(article.title)}</a></h2><p>${escapeHtml(article.summary)}</p></article>`;
    })
    .join("");
  return documentPage(
    "Insights | Birch Reserve",
    "Evidence-led advertising publication and insights for health, wellness, and retail.",
    `<h1>Insights &amp; Evidence</h1>
<p>Measured, evidence-led reporting on health, wellness, and trusted retail contexts. Public readings from the Birch Reserve editorial desk.</p>
${cards || "<p>No insights published yet.</p>"}`,
    "/insights",
  );
}

function bodyWithoutRepeatedTitle(article: PublicArticle): string {
  const lines = article.body.replaceAll("\r\n", "\n").split("\n");
  if (lines[0]?.trim() !== `# ${article.title}`) return article.body;
  let index = 1;
  while (lines[index]?.trim() === "") index += 1;
  return lines.slice(index).join("\n");
}

function articleHtml(article: PublicArticle): string {
  const when = article.publishedAt
    ? article.publishedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "";
  return documentPage(
    `${article.title} | Birch Reserve`,
    article.summary,
    `<p class="fine"><a href="/insights">Insights</a>${when ? ` · ${escapeHtml(when)}` : ""} · ${escapeHtml(article.topic)}</p>
<h1>${escapeHtml(article.title)}</h1>
<p class="fine">${escapeHtml(article.authorName)}</p>
${renderMarkdown(bodyWithoutRepeatedTitle(article))}
${article.citations.length
    ? `<h2>Sources</h2><ul>${article.citations.map((citation) => `<li><a href="${escapeHtml(citation.url)}">${escapeHtml(citation.label || citation.title)}</a> <span class="fine">${escapeHtml(citation.publisher)}</span></li>`).join("")}</ul>`
    : ""}`,
    `/insights/${article.slug}`,
  );
}


const KIT_HTML = documentPage(
  "Creative brief — Birch Reserve placements",
  "What to send for Birch Reserve category placements: square still, optional 15s silent motion, destination URL, category, and contact.",
  `<h1>Creative brief for Birch Reserve placements</h1>
<p class="fine">${escapeHtml(SELLER)}</p>
<p>This page is the creative brief for a Birch Reserve category placement. It is not a media-kit demos dump. Captions and mock placements are illustrative until an insertion order names the clinic layer.</p>
<h2>What to send</h2>
<ul>
<li>Square still (primary creative)</li>
<li>Optional 15-second silent motion</li>
<li>Destination URL</li>
<li>One of the eight brand categories</li>
<li>Contact email for creative and IO follow-up</li>
</ul>
<p class="fine">Caption: illustrative until an insertion order names the clinic layer.</p>
<h2>Eight brand categories</h2>
<ul>
<li>Pain relief / topicals</li>
<li>Recovery hardware</li>
<li>Nutrition</li>
<li>Sleep</li>
<li>Meal prep</li>
<li>Women’s health</li>
<li>Men’s health</li>
<li>Diagnostics / services</li>
</ul>
<p>Categories stay open to more than one brand; no brand gets more than 20%. Not eight websites.</p>
<h2>Formats (context only)</h2>
<p>Placement formats for IO discussion — not CTR or impression guarantees:</p>
<ul>
<li>post_checkout</li>
<li>scheduled_service</li>
<li>recovery_plan</li>
<li>member_hub</li>
<li>motion_15s</li>
</ul>
<h2>Contact</h2>
<p><a href="mailto:randy@scalehealth.ca">randy@scalehealth.ca</a> · human calculator: <a href="/buycalc">/buycalc</a></p>
<p><a href="/sample-io">Sample insertion order</a> · <a href="/terms">Terms</a></p>`,
  "/kit",
);

router.get("/terms", (_req, res) => {
  sendPage(res, TERMS_HTML);
});

router.get("/privacy", (_req, res) => {
  sendPage(res, PRIVACY_HTML);
});

router.get("/sample-io", (_req, res) => {
  sendPage(res, SAMPLE_IO_HTML);
});

router.get("/kit", (_req, res) => {
  sendPage(res, KIT_HTML);
});

router.get("/insights", async (_req, res) => {
  sendPage(res, insightsIndexHtml(await listReadableArticles()));
});

router.get("/insights/:slug", async (req, res) => {
  const slug = req.params.slug;
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    res.status(404).type("html").send(documentPage("Article not found — Birch Reserve", "That insight is not published.", "<h1>Article not found</h1><p><a href=\"/insights\">Insights</a></p>", "/insights"));
    return;
  }
  if (isFoldedPublicInsight(slug)) {
    // Near-duplicate filler posts were folded into one article (Nov 12 2026).
    res.redirect(301, `/insights/${FOLDED_INSIGHT_TARGET_SLUG}`);
    return;
  }
  const articles = await listReadableArticles();
  const article = articles.find((item) => item.slug === slug);
  if (!article) {
    res.status(404).type("html").send(documentPage("Article not found — Birch Reserve", "That insight is not published.", "<h1>Article not found</h1><p><a href=\"/insights\">Insights</a></p>", "/insights"));
    return;
  }
  sendPage(res, articleHtml(article));
});

export default router;
