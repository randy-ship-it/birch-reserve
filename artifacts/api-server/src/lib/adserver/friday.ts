/**
 * Friday sync (existing intake integration, lib/fridayPush.ts config + endpoint). Aggregates only:
 * - one record per campaign (budget, spent, viewable impressions, clicks, conversions, pacing),
 * - one per APPROVED royalty statement,
 * - one per permanent print QR code (standalone + campaign-linked scan/request/conversion totals), and
 * - one per active edition (zero-PII subscriber, survey, web-analytics, digital ad, and QR aggregates).
 * No visitor-level data, reader PII, or IP addresses are ever sent. Test records are sent only when asked and tagged birch:qa-test.
 */
import { fridayConfig, fridayIntakeUrl } from "../fridayPush";
import { MICROS, placementLabel } from "./config";
import { pacingState, type Campaign } from "./engine";
import * as store from "./store";

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
let fetchImpl: Fetch = (u, i) => fetch(u, i);
export function setAdsFridayFetchForTests(f: Fetch | null): void {
  fetchImpl = f ?? ((u, i) => fetch(u, i));
}

const major = (m: number) => Math.round(m / 10_000) / 100;

export function campaignPayload(c: Campaign, t: store.Totals, cfg: { workspace: string; stage: string }, now = Date.now()): Record<string, unknown> {
  const lines = [
    `Birch Reserve ad campaign (${c.status}, pacing ${pacingState(c, now).replace("_", " ")}).`,
    `Bought: ${placementLabel(c.primaryPlacement)} · ${c.pricing.toUpperCase()}${c.allowSubstitute ? " · auto-move on" : ""}`,
    `Budget ${major(c.budgetMicros)} ${c.currency.toUpperCase()} · spent ${major(c.spentMicros)} · left ${major(Math.max(0, c.budgetMicros - c.spentMicros))}`,
    `Delivery (aggregate): ${t.views} viewable impressions, ${t.clicks} clicks, ${t.convs} conversions`,
    c.flightStart ? `Flight ${c.flightStart.toISOString().slice(0, 10)} to ${c.flightEnd?.toISOString().slice(0, 10) ?? "?"}` : "Flight not set yet",
    c.orderRef ? `Order: ${c.orderRef}` : "",
    c.isTest ? "QA TEST CAMPAIGN (is_test): safe to ignore / delete." : "",
    `Admin: https://birchreserve.net/ads/admin#campaigns · campaign ${c.id}`,
  ].filter(Boolean);
  return {
    externalId: `birch-ads-campaign-${c.id}`,
    email: c.accountEmail,
    company: c.brand,
    message: lines.join("\n"),
    site: "birchreserve.net",
    org: cfg.workspace,
    source: "Birch ad system",
    kind: "form",
    path: "/ads/admin",
    stage: cfg.stage,
    tags: ["birch-inbound", "birch:ads-campaign", `birch:ads-${c.status}`, ...(c.isTest ? ["birch:qa-test"] : [])],
    value: major(c.budgetMicros),
    meta: {
      ads_campaign_id: c.id, ads_status: c.status, ads_currency: c.currency, ads_budget: major(c.budgetMicros), ads_spent: major(c.spentMicros),
      ads_views: t.views, ads_clicks: t.clicks, ads_conversions: t.convs, ads_conversion_value: Math.round((t.convValueMicros / MICROS) * 100) / 100, is_test: c.isTest,
    },
  };
}

export function qrLinkPayload(
  link: store.QrLink,
  stats: { total: store.QrCodeStats; last30d: store.QrCodeStats },
  cfg: { workspace: string; stage: string },
): Record<string, unknown> {
  const label = link.locationLabel || link.slotKey || link.code;
  const lines = [
    `Birch Reserve permanent print QR (${link.active ? "active" : "inactive"}, kind ${link.kind}).`,
    `Code: ${link.code}${link.slotKey ? ` · Slot: ${link.slotKey}` : ""}`,
    `Target: ${link.destinationUrl}`,
    `Scans (all-time): ${stats.total.scans} · Requests: ${stats.total.requests} · Conversions: ${stats.total.convs}`,
    `Last 30 days: ${stats.last30d.scans} scans · ${stats.last30d.requests} requests · ${stats.last30d.convs} conversions`,
    link.isTest ? "QA TEST QR (is_test): safe to ignore / delete." : "",
  ].filter(Boolean);
  return {
    externalId: `birch-ads-qr-${link.code}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 160),
    company: label.slice(0, 160),
    message: lines.join("\n"),
    site: "birchreserve.net",
    org: cfg.workspace,
    source: "Birch ad system",
    kind: "form",
    path: "/ads/admin#qr",
    stage: cfg.stage,
    tags: ["birch:ads-qr", `birch:qr-${link.kind}`, ...(link.isTest ? ["birch:qa-test"] : [])],
    meta: {
      qr_code: link.code,
      qr_kind: link.kind,
      qr_label: link.locationLabel ?? "",
      qr_slot_key: link.slotKey ?? "",
      qr_campaign_id: link.campaignId ?? "",
      qr_target_url: link.destinationUrl,
      qr_utm_campaign: link.utmCampaign,
      qr_active: link.active,
      qr_total_scans: stats.total.scans,
      qr_total_requests: stats.total.requests,
      qr_total_conversions: stats.total.convs,
      qr_scans_last_30d: stats.last30d.scans,
      qr_requests_last_30d: stats.last30d.requests,
      qr_conversions_last_30d: stats.last30d.convs,
      is_test: link.isTest,
    },
  };
}

export function editionSummaryPayload(
  s: store.EditionAggregateSummary,
  cfg: { workspace: string; stage: string },
): Record<string, unknown> {
  const lines = [
    `The Birch edition aggregate summary (${s.pubSlug} · Issue ${s.issue}, zero PII).`,
    `Subscribers: ${s.subscribersTotal} total (${s.subscribersIssueTotal} on issue ${s.issue})`,
    `Survey: ${s.surveyResponsesTotal} anonymous responses · ${s.surveyUnlocksTotal} result unlocks`,
    `Web analytics (30d): ${s.pageViews30d} page views · ${s.surveyStarts30d} survey starts · ${s.surveySubmits30d} submits · ${s.sponsorClicks30d} sponsor clicks · ${s.shareClicks30d} shares`,
    `Ad counter (30d): ${s.digitalAdViews30d} digital viewable impressions · ${s.digitalAdClicks30d} digital outbound clicks`,
    `Print QR scans: ${s.qrScansTotal} all-time (${s.qrScans30d} in last 30d)`,
  ];
  return {
    externalId: `birch-edition-summary-${s.pubSlug}-${s.issue}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 160),
    company: `The Birch (${s.pubSlug} #${s.issue})`.slice(0, 160),
    message: lines.join("\n"),
    site: "birchreserve.net",
    org: cfg.workspace,
    source: "Birch edition analytics",
    kind: "form",
    path: `/editions/${s.pubSlug}/${s.issue}/live`,
    stage: cfg.stage,
    tags: ["birch:edition-summary", `birch:edition-${s.pubSlug}-${s.issue}`],
    meta: {
      edition_pub_slug: s.pubSlug,
      edition_issue: s.issue,
      edition_subscribers_total: s.subscribersTotal,
      edition_subscribers_issue_total: s.subscribersIssueTotal,
      edition_survey_responses_total: s.surveyResponsesTotal,
      edition_survey_unlocks_total: s.surveyUnlocksTotal,
      edition_analytics_events_30d: s.analyticsEvents30d,
      edition_page_views_30d: s.pageViews30d,
      edition_survey_starts_30d: s.surveyStarts30d,
      edition_survey_submits_30d: s.surveySubmits30d,
      edition_sponsor_clicks_30d: s.sponsorClicks30d,
      edition_expert_link_clicks_30d: s.expertLinkClicks30d,
      edition_share_clicks_30d: s.shareClicks30d,
      edition_digital_ad_views_30d: s.digitalAdViews30d,
      edition_digital_ad_clicks_30d: s.digitalAdClicks30d,
      edition_qr_scans_30d: s.qrScans30d,
      edition_qr_scans_total: s.qrScansTotal,
    },
  };
}

async function post(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = fridayConfig();
  if (!cfg) return { ok: false, status: 0, error: "friday_not_configured" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(fridayIntakeUrl(cfg.url), {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.key}`, "content-type": "application/json", "x-birch-lead-id": String(payload.externalId) },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    await res.text().catch(() => "");
    return res.ok ? { ok: true, status: res.status } : { ok: false, status: res.status, error: `Friday HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message.slice(0, 120) : "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export const fridayReady = () => fridayConfig() !== null;

export async function syncToFriday(
  opts: { campaignId?: string; includeTest?: boolean; royalties?: boolean; qr?: boolean; editions?: boolean } = {},
): Promise<{ sent: number; failed: number; skipped: number; errors: string[] }> {
  const cfg = fridayConfig();
  const out = { sent: 0, failed: 0, skipped: 0, errors: [] as string[] };
  if (!cfg) {
    out.errors.push("friday_not_configured");
    return out;
  }
  const sendOne = async (payload: Record<string, unknown>) => {
    const r = await post(payload);
    if (r.ok) out.sent += 1;
    else {
      out.failed += 1;
      if (r.error) out.errors.push(r.error);
    }
  };
  let campaigns = opts.campaignId ? [await store.getCampaign(opts.campaignId)].filter((c): c is Campaign => c !== null) : await store.listCampaigns();
  if (!opts.includeTest && !opts.campaignId) campaigns = campaigns.filter((c) => !c.isTest);
  const totals = await store.totalsByCampaign(campaigns.map((c) => c.id));
  for (const c of campaigns) {
    await sendOne(campaignPayload(c, totals.get(c.id) ?? { serves: 0, views: 0, clicks: 0, convs: 0, convValueMicros: 0, spendMicros: 0 }, cfg));
  }
  if (opts.royalties !== false && !opts.campaignId) {
    for (const r of (await store.royalties(3)).filter((x) => x.status !== "calculated")) {
      await sendOne({
        externalId: `birch-ads-royalty-${r.partner}-${r.month}-${r.currency}`.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 160),
        company: r.partner,
        message: `Birch Reserve royalty statement ${r.month} (${r.currency.toUpperCase()}), APPROVED by ${r.approvedBy}.\nDelivered spend ${major(r.grossMicros)} · share ${(r.shareBps ?? 0) / 100}% · payable ${major(r.payableMicros ?? 0)}.\nCalculated from delivered ads on this partner's hub slots. Payment is sent manually by Randy; nothing pays automatically.`,
        site: "birchreserve.net", org: cfg.workspace, source: "Birch ad system", kind: "form", path: "/ads/admin#royalties", stage: cfg.stage,
        tags: ["birch:ads-royalty"], value: major(r.payableMicros ?? 0),
        meta: { royalty_partner: r.partner, royalty_month: r.month, royalty_currency: r.currency, royalty_gross: major(r.grossMicros), royalty_payable: major(r.payableMicros ?? 0) },
      });
    }
  }
  if (opts.qr !== false && !opts.campaignId) {
    const includeTest = Boolean(opts.includeTest);
    const qrLinks = await store.listQrLinks({ includeTest });
    const codes = qrLinks.map((q) => q.code);
    const [allStats, stats30d] = await Promise.all([
      store.qrStatsByCode({ codes, includeTest, sinceDays: 3650 }),
      store.qrStatsByCode({ codes, includeTest, sinceDays: 30 }),
    ]);
    const zero = (): store.QrCodeStats => ({ scans: 0, requests: 0, convs: 0, convValueMicros: 0 });
    for (const link of qrLinks) {
      await sendOne(
        qrLinkPayload(
          link,
          { total: allStats.get(link.code) ?? zero(), last30d: stats30d.get(link.code) ?? zero() },
          cfg,
        ),
      );
    }
  }
  if (opts.editions !== false && !opts.campaignId) {
    const summaries = await store.listEditionAggregateSummaries({ includeTest: Boolean(opts.includeTest), days: 30 });
    for (const s of summaries) {
      await sendOne(editionSummaryPayload(s, cfg));
    }
  }
  await store.audit("system", "friday.sync", opts.campaignId ?? "all", JSON.stringify(out));
  return out;
}
