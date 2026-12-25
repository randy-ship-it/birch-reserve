/**
 * Ad system persistence (Postgres). Production uses the public schema; every other runtime uses the ads_preview schema
 * in the same database, so preview QA never touches production delivery, ledgers or statements.
 * All DDL is additive (CREATE ... IF NOT EXISTS). Aggregate reporting only: no visitor-level rows leave this module.
 */
import { AD_DEFAULTS, AD_SLOTS, PUBLICATION_CLICK_WINDOW_DAYS, findSlot, isPublicationCampaign, setContractHubs, type ContractHub, type Placement } from "./config";
import type { Campaign, CampaignStatus, Pricing } from "./engine";
import { channelOf, dueDate, gatePassed, overrideLabel, ratesAt, splitCharges, splitReferralOrders, type Channel, type ChannelRateRow, type ChargeLine, type Gate, type MonthAgg, type RateRow, type RecipientRow, type Tier } from "./payoutSplit";
import { listReferralOrders, toLine } from "./referrals";
import { describeRates, normalizePlacementRates, type RatesInput } from "./rateInput";

export type Queryable = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }> };

let poolOverride: Queryable | null = null;
let schemaOverride: string | null = null;
export function setAdPoolForTests(p: Queryable | null, schema: string | null = null): void {
  poolOverride = p;
  schemaOverride = schema;
  ready = null;
  hubServingCache = null;
  invAt = 0;
}

const isProductionRuntime = () => process.env.VERCEL_ENV === "production" || (!process.env.VERCEL_ENV && process.env.NODE_ENV === "production" && process.env.ADS_STORE === "public");
export const adSchema = () => schemaOverride ?? (isProductionRuntime() ? "public" : "ads_preview");

async function pool(): Promise<Queryable> {
  if (poolOverride) return poolOverride;
  return (await import("@workspace/db")).pool as unknown as Queryable;
}

export async function rawAdPool(): Promise<Queryable> {
  return pool();
}

export const S = () => adSchema();
const DDL = (s: string) => [
  `CREATE SCHEMA IF NOT EXISTS ${s}`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_email text NOT NULL, brand text NOT NULL, category text,
    order_ref text, order_kind text, currency text NOT NULL DEFAULT 'usd', budget_micros bigint NOT NULL DEFAULT 0,
    spent_micros bigint NOT NULL DEFAULT 0, pricing text NOT NULL DEFAULT 'cpm', primary_placement text NOT NULL DEFAULT 'post_purchase',
    hubs text[] NOT NULL DEFAULT '{}', allow_substitute boolean NOT NULL DEFAULT true, rate_multiplier_bps integer NOT NULL DEFAULT 10000,
    flight_start timestamptz, flight_end timestamptz, status text NOT NULL DEFAULT 'draft', click_url text,
    freq_cap_per_day integer NOT NULL DEFAULT ${AD_DEFAULTS.freqCapPerDay}, click_window_days integer NOT NULL DEFAULT ${AD_DEFAULTS.clickWindowDays},
    view_window_days integer NOT NULL DEFAULT ${AD_DEFAULTS.viewWindowDays}, exclusive boolean NOT NULL DEFAULT false,
    is_test boolean NOT NULL DEFAULT false, notes text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_campaigns_order_ref ON ${s}.ad_campaigns (order_ref) WHERE order_ref IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS ad_campaigns_email ON ${s}.ad_campaigns (account_email)`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_creatives (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid NOT NULL, mime text NOT NULL, width integer NOT NULL, height integer NOT NULL,
    bytes integer NOT NULL, data bytea NOT NULL, alt text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending',
    uploaded_by text, reviewed_by text, reviewed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ad_creatives_campaign ON ${s}.ad_creatives (campaign_id)`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_events (
    id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, campaign_id uuid, creative_id uuid,
    slot_key text, hub text, placement text, eligibility text, cost_micros bigint NOT NULL DEFAULT 0, currency text,
    vid_hash text, dedupe_key text, click_id text, value_micros bigint, attributed_via text, is_test boolean NOT NULL DEFAULT false)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_events_dedupe ON ${s}.ad_events (dedupe_key)`,
  `CREATE INDEX IF NOT EXISTS ad_events_campaign_at ON ${s}.ad_events (campaign_id, at)`,
  `CREATE INDEX IF NOT EXISTS ad_events_click ON ${s}.ad_events (click_id) WHERE click_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS ad_events_freq ON ${s}.ad_events (vid_hash, campaign_id) WHERE vid_hash IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_ledger (
    id bigserial PRIMARY KEY, campaign_id uuid NOT NULL, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL,
    bucket text, slot_key text, partner text, units integer NOT NULL DEFAULT 0, amount_micros bigint NOT NULL, currency text NOT NULL,
    note text, actor text, is_test boolean NOT NULL DEFAULT false)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_ledger_bucket ON ${s}.ad_ledger (bucket)`,
  `CREATE INDEX IF NOT EXISTS ad_ledger_campaign ON ${s}.ad_ledger (campaign_id, at)`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_partners (partner text PRIMARY KEY, share_bps integer, updated_by text, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_payouts (
    partner text NOT NULL, month text NOT NULL, currency text NOT NULL, gross_micros bigint NOT NULL, share_bps integer NOT NULL,
    payable_micros bigint NOT NULL, status text NOT NULL DEFAULT 'approved', approved_by text, approved_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (partner, month, currency))`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_alert_prefs (email text PRIMARY KEY, categories text[] NOT NULL DEFAULT '{}', opted_in boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_promo_codes (
    code_key text PRIMARY KEY, code text NOT NULL, aliases text[] NOT NULL DEFAULT '{}', credit_micros bigint NOT NULL, currency text NOT NULL DEFAULT 'usd',
    max_redemptions integer, active boolean NOT NULL DEFAULT true, expires_at timestamptz, created_by text, notes text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_promo_redemptions (
    id bigserial PRIMARY KEY, code_key text NOT NULL, email text NOT NULL, domain_key text, company text, site text NOT NULL DEFAULT 'birch', st text, src text,
    session_id text, campaign_id uuid, credit_micros bigint NOT NULL, status text NOT NULL DEFAULT 'pending', is_test boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(), applied_at timestamptz)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_promo_red_email ON ${s}.ad_promo_redemptions (code_key, email) WHERE status <> 'void'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_promo_red_domain ON ${s}.ad_promo_redemptions (code_key, domain_key) WHERE domain_key IS NOT NULL AND status <> 'void'`,
  `CREATE INDEX IF NOT EXISTS ad_promo_red_session ON ${s}.ad_promo_redemptions (session_id) WHERE session_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_street_members (id text PRIMARY KEY, label text NOT NULL, active boolean NOT NULL DEFAULT true, created_by text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_street_qrs (
    id bigserial PRIMARY KEY, member text NOT NULL, label text NOT NULL, site text NOT NULL DEFAULT 'birch', url text NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (member, label))`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_street_events (
    id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), member text NOT NULL, kind text NOT NULL, qr text, site text, ref text,
    amount_cents bigint, currency text, is_test boolean NOT NULL DEFAULT false, dedupe_key text)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_street_events_dedupe ON ${s}.ad_street_events (dedupe_key) WHERE dedupe_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS ad_street_events_member ON ${s}.ad_street_events (member, kind)`,
  `INSERT INTO ${s}.ad_promo_codes (code_key, code, aliases, credit_micros, notes, created_by) VALUES
    ('street100','STREET100','{streetteam100,streetteamhundred,streethundred}',100000000,'Street team: $100 USD ad credit handed out by street team members. Ad spend only, no cash value, non-transferable.','seed') ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_hub_proofs (
    id text PRIMARY KEY, hub_key text NOT NULL, hub_name text NOT NULL, hub_url text, contact_name text, email text NOT NULL, channel text NOT NULL, reach integer NOT NULL, note text,
    mime text NOT NULL, bytes integer NOT NULL, sha256 text, data bytea NOT NULL, status text NOT NULL DEFAULT 'pending', reviewer text, reviewed_at timestamptz, review_note text,
    redemption_id bigint, is_test boolean NOT NULL DEFAULT false, site text NOT NULL DEFAULT 'birch', created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ad_hub_proofs_hub ON ${s}.ad_hub_proofs (hub_key) WHERE status <> 'rejected'`,
  `INSERT INTO ${s}.ad_promo_codes (code_key, code, credit_micros, notes, created_by) VALUES
    ('internalhubproof100','HUBPROOF100',100000000,'Internal: hub activation proof, $100 ad credit issued by an admin after review. Not redeemable by the public.','seed') ON CONFLICT DO NOTHING`,
  `INSERT INTO ${s}.ad_street_members (id, label, created_by) VALUES ('bridget','Bridget','seed'),('mona','Mona','seed') ON CONFLICT DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_hubs (
    key text PRIMARY KEY, name text NOT NULL, category text NOT NULL DEFAULT '', url text NOT NULL, partner text NOT NULL, contract_ref text NOT NULL,
    status text NOT NULL DEFAULT 'live', is_test boolean NOT NULL DEFAULT false, created_by text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS seller text NOT NULL DEFAULT 'birch'`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS internal boolean NOT NULL DEFAULT false`,
  // Negotiated rates (CAD cents) and agency commission (bps). All NULL = starter rate card, no commission: existing campaigns bill exactly as before.
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS negotiated_cpm_cents integer`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS negotiated_cpc_cents integer`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS placement_rates jsonb`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS commission_bps integer`,
  // Who changed a campaign's negotiated rates or commission, and when. A change applies to delivery from then on only.
  `CREATE TABLE IF NOT EXISTS ${s}.ad_rate_log (
    id bigserial PRIMARY KEY, campaign_id uuid NOT NULL, at timestamptz NOT NULL DEFAULT now(), actor text NOT NULL, note text, before jsonb, after jsonb)`,
  `CREATE INDEX IF NOT EXISTS ad_rate_log_campaign ON ${s}.ad_rate_log (campaign_id, at)`,
  // Per-hub ad serving switch (default OFF). Only Randy or Jon turn it on; every change is a new row (history) + audit line.
  `CREATE TABLE IF NOT EXISTS ${s}.ad_hub_serving (id bigserial PRIMARY KEY, hub text NOT NULL, enabled boolean NOT NULL, approved_by text NOT NULL, actor text NOT NULL, note text, at timestamptz NOT NULL DEFAULT now())`,
  // Channel is stamped on each charge when it is charged, so editing a campaign's seller / internal flag later never rewrites past lines. NULL (older lines) = brokerage.
  `ALTER TABLE ${s}.ad_ledger ADD COLUMN IF NOT EXISTS channel text`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_channel_rates (
    id bigserial PRIMARY KEY, channel text NOT NULL, override_bps integer NOT NULL, effective_at timestamptz NOT NULL DEFAULT now(), actor text, note text, created_at timestamptz NOT NULL DEFAULT now())`,
  `INSERT INTO ${s}.ad_channel_rates (channel, override_bps, effective_at, actor, note) SELECT ch, 500, date_trunc('hour', now()), 'seed', 'Randy voice Nov 21 2026 2:45 PM: Birch fee 5% when sold organically off Scale Health or run internally (cost accounting)' FROM (VALUES ('scale_direct'), ('internal')) v(ch) WHERE NOT EXISTS (SELECT 1 FROM ${s}.ad_channel_rates)`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS review_note text`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS source_ref text`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'image'`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS format text`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS duration_ms integer`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS headline text`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS cta text`,
  `ALTER TABLE ${s}.ad_creatives ADD COLUMN IF NOT EXISTS warnings text`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_creative_variants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), creative_id uuid NOT NULL, role text NOT NULL, mime text NOT NULL, width integer NOT NULL, height integer NOT NULL,
    bytes integer NOT NULL, data bytea NOT NULL, created_by text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ad_creative_variants_creative ON ${s}.ad_creative_variants (creative_id)`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS paid_ref text`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS paid_by text`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS paid_at timestamptz`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_rate_history (
    id bigserial PRIMARY KEY, partner text, override_bps integer, hub_bps integer, tiers jsonb, source text NOT NULL DEFAULT 'ad',
    effective_at timestamptz NOT NULL DEFAULT now(), actor text, note text, created_at timestamptz NOT NULL DEFAULT now())`,
  `INSERT INTO ${s}.ad_rate_history (partner, override_bps, hub_bps, effective_at, actor, note) SELECT NULL, 2000, 3500, date_trunc('hour', now()), 'seed', 'Randy voice Nov 21 2026 1:09 PM: 20% Birch override off the top, hub 35% of net' WHERE NOT EXISTS (SELECT 1 FROM ${s}.ad_rate_history WHERE partner IS NULL)`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_override_recipients (
    id bigserial PRIMARY KEY, rkey text NOT NULL, name text NOT NULL, kind text NOT NULL, pct_bps integer NOT NULL, scope_partner text, scope_campaign text,
    active boolean NOT NULL DEFAULT true, payout_ref text, effective_at timestamptz NOT NULL DEFAULT now(), actor text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_hub_alerts_sent (hub_key text NOT NULL, email text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (hub_key, email))`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_hub_gates (
    partner text PRIMARY KEY, live boolean NOT NULL DEFAULT false, has_transactions boolean NOT NULL DEFAULT false, audience_activated boolean NOT NULL DEFAULT false,
    override boolean NOT NULL DEFAULT false, override_note text, updated_by text, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_settings (key text PRIMARY KEY, value text NOT NULL, updated_by text, updated_at timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS kind text`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS label text`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS payee_ref text`,
  `ALTER TABLE ${s}.ad_payouts ADD COLUMN IF NOT EXISTS batch_id text`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_audit (id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), actor text, action text NOT NULL, target text, detail text)`,
  `INSERT INTO ${s}.ad_street_qrs (member, label, site, url, created_by) VALUES ('bridget','birch-intake','birch','https://birchreserve.net/intake?code=STREET100&st=bridget&qr=birch-intake','seed'),('bridget','scale-intake','scale','https://scalehealth.ca/intake?code=STREET100&st=bridget&qr=scale-intake','seed'),('mona','birch-intake','birch','https://birchreserve.net/intake?code=STREET100&st=mona&qr=birch-intake','seed'),('mona','scale-intake','scale','https://scalehealth.ca/intake?code=STREET100&st=mona&qr=scale-intake','seed'),('mona','scale-intake-digital','scale','https://scalehealth.ca/intake?code=STREET100&st=mona&qr=scale-intake-digital','seed') ON CONFLICT DO NOTHING`,
  // Referral attribution (Randy, Nov 21 2026 4:07 PM): every paid order a street-team / partner link or QR brought in is stamped on the
  // order (campaign) and gets one row in ad_referral_orders, the basis for referral commission lines. docs/ads/ARCHITECTURE.md "Referral attribution".
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS referrer text`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS referrer_qr text`,
  `ALTER TABLE ${s}.ad_campaigns ADD COLUMN IF NOT EXISTS referrer_site text`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_referral_orders (
    id bigserial PRIMARY KEY, session_id text NOT NULL UNIQUE, campaign_id uuid, member text NOT NULL, qr text, code text, site text NOT NULL DEFAULT 'birch',
    amount_cents bigint NOT NULL, currency text NOT NULL, order_kind text, brand text, is_test boolean NOT NULL DEFAULT false, paid_at timestamptz NOT NULL DEFAULT now(), created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ad_referral_orders_member ON ${s}.ad_referral_orders (member, paid_at)`,
  `ALTER TABLE ${s}.ad_override_recipients ADD COLUMN IF NOT EXISTS scope_referrer text`,
  // Simar (Randy, Nov 23 2026 12:23 PM): ad sales credited to him through the street-team QR / link system. Rate is stored per referrer
  // (this recipient row, scope_referrer = 'simar'), so other ambassadors keep their own. 10% of the sale = 50% of Birch's 20% brokerage.
  `ALTER TABLE ${s}.ad_override_recipients ADD COLUMN IF NOT EXISTS basis text NOT NULL DEFAULT 'pool'`,
  `ALTER TABLE ${s}.ad_referral_orders ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'paid'`,
  `ALTER TABLE ${s}.ad_referral_orders ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'card'`,
  `ALTER TABLE ${s}.ad_referral_orders ADD COLUMN IF NOT EXISTS paid_ref text`,
  `ALTER TABLE ${s}.ad_referral_orders ADD COLUMN IF NOT EXISTS buyer_email text`,
  `ALTER TABLE ${s}.ad_referral_orders ADD COLUMN IF NOT EXISTS via text`,
  `CREATE TABLE IF NOT EXISTS ${s}.ad_referral_touch (
    touch_key text PRIMARY KEY, kind text NOT NULL, member text NOT NULL, qr text, site text NOT NULL DEFAULT 'birch', first_at timestamptz NOT NULL DEFAULT now(), is_test boolean NOT NULL DEFAULT false)`,
  `INSERT INTO ${s}.ad_street_members (id, label, created_by) VALUES ('simar','Simar','seed') ON CONFLICT DO NOTHING`,
  `INSERT INTO ${s}.ad_street_qrs (member, label, site, url, created_by) VALUES ('simar','scale-intake','scale','https://scalehealth.ca/intake?st=simar&qr=scale-intake','seed'),('simar','birch-intake','birch','https://birchreserve.net/intake?st=simar&qr=birch-intake','seed') ON CONFLICT DO NOTHING`,
  `INSERT INTO ${s}.ad_override_recipients (rkey, name, kind, pct_bps, scope_referrer, basis, active, effective_at, actor)
    SELECT 'ref-simar', 'Simar', 'commission', 1000, 'simar', 'gross', true, date_trunc('hour', now()), 'seed: Randy Nov 23 2026 12:23 PM, 10% of ad sales (50% of the 20% brokerage)' WHERE NOT EXISTS (SELECT 1 FROM ${s}.ad_override_recipients WHERE rkey = 'ref-simar')`,
  // One-shot QA hygiene (Nov 21 2026): the live referral e2e (4:25:34–4:28:31 PM ET, before it marked itself as test) logged
  // visit / scan rows for bridget (birch, birch-intake) and mona (scale, scale-intake-digital). Flag them is_test (never deleted;
  // reversible from the ids in the audit row) so street-team stats stay real-only. Runs once, guarded by its audit row.
  `WITH upd AS (UPDATE ${s}.ad_street_events SET is_test = true
     WHERE is_test = false AND kind IN ('visit','scan') AND at >= '2026-11-21T21:25:00Z' AND at <= '2026-11-21T21:29:00Z'
       AND ((member = 'bridget' AND site = 'birch' AND (qr IS NULL OR qr = 'birch-intake')) OR (member = 'mona' AND site = 'scale' AND (qr IS NULL OR qr = 'scale-intake-digital')))
       AND NOT EXISTS (SELECT 1 FROM ${s}.ad_audit WHERE action = 'street.qa_flag' AND target = 'referral-e2e-2026-11-21')
     RETURNING id)
   INSERT INTO ${s}.ad_audit (actor, action, target, detail)
   SELECT 'migration', 'street.qa_flag', 'referral-e2e-2026-11-21', 'flagged ' || count(*) || ' street events as test: ids ' || coalesce(string_agg(id::text, ',' ORDER BY id), 'none')
   FROM upd HAVING NOT EXISTS (SELECT 1 FROM ${s}.ad_audit WHERE action = 'street.qa_flag' AND target = 'referral-e2e-2026-11-21')`,
  `INSERT INTO ${s}.ad_audit (actor, action, target, detail) SELECT 'seed','street.qr','mona/scale-intake-digital','https://scalehealth.ca/intake?code=STREET100&st=mona&qr=scale-intake-digital (Mona digital Scale intake QR registered)' WHERE NOT EXISTS (SELECT 1 FROM ${s}.ad_audit WHERE action = 'street.qr' AND target = 'mona/scale-intake-digital')`,
  // Permanent print QR redirects + per-code event attribution (additive only; mirrors scripts/sql/2026-12-24-ad-qr-links.sql).
  `CREATE TABLE IF NOT EXISTS ${s}.ad_qr_links (
    code text PRIMARY KEY, campaign_id uuid, slot_key text, creative_id uuid, destination_url text NOT NULL,
    utm_campaign text NOT NULL, kind text NOT NULL, location_label text, active boolean NOT NULL DEFAULT true,
    is_test boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS ad_qr_links_campaign ON ${s}.ad_qr_links (campaign_id) WHERE campaign_id IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS ad_qr_links_kind ON ${s}.ad_qr_links (kind)`,
  `ALTER TABLE ${s}.ad_events ADD COLUMN IF NOT EXISTS qr_code text`,
  `CREATE INDEX IF NOT EXISTS ad_events_qr_code ON ${s}.ad_events (qr_code) WHERE qr_code IS NOT NULL`,
  // Idempotent permanent Issue 01 QR code seeds (mirrors scripts/sql/2026-12-25-rosedale-01-qr-seeds.sql).
  `INSERT INTO ${s}.ad_qr_links (code, slot_key, destination_url, utm_campaign, kind, location_label, active, is_test)
   VALUES
     ('birch-rs01-cj-escapes', 'pub-rosedale-01.p06', 'https://calmjoints.org/?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p06-escapes', 'rosedale-01', 'sponsor', 'The Birch Rosedale 01 · Page 06 Escapes (Calm Joints)', true, false),
     ('birch-rs01-cj-home', 'pub-rosedale-01.p09', 'https://calmjoints.org/?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p09-home', 'rosedale-01', 'sponsor', 'The Birch Rosedale 01 · Page 09 Directory (Calm Joints)', true, false),
     ('birch-rs01-club-back', 'pub-rosedale-01.p12', 'https://birchreserve.net/thebirch/rosedale?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p12-back', 'rosedale-01', 'reader', 'The Birch Rosedale 01 · Page 12 Back Cover (The Birch Club)', true, false),
     ('birch-rs01-survey', 'pub-rosedale-01.p04', 'https://birchreserve.net/thebirch/rosedale/survey?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p04-survey', 'rosedale-01', 'survey', 'The Birch Rosedale 01 · Page 04 The Rosedale Survey', true, false),
     ('birch-rs01-blind-table', 'pub-rosedale-01.p10', 'https://birchreserve.net/editions/rosedale/01/the-table.html?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p10-blind-table#blind-table', 'rosedale-01', 'reader', 'The Birch Rosedale 01 · Page 10 Blind Table Ballot', true, false),
     ('birch-rs01-partner-obc', 'pub-rosedale-01.p20', 'https://birchreserve.net/editions/rosedale/request?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p20-partner-obc', 'rosedale-01', 'sponsor', 'The Birch Rosedale 01 · Page 20 Back Cover (Business Inquiries)', true, false),
     ('birch-rs01-cover-digital', 'pub-rosedale-01.p01', 'https://birchreserve.net/thebirch/rosedale?utm_source=thebirch&utm_medium=print_qr&utm_campaign=rosedale-01&utm_content=p01-cover', 'rosedale-01', 'reader', 'The Birch Rosedale 01 · Page 01 Cover (Digital Edition)', true, false)
   ON CONFLICT (code) DO NOTHING`,
  // Edition reader subscribers (additive only; mirrors scripts/sql/2026-12-24-edition-subscribers.sql).
  `CREATE TABLE IF NOT EXISTS ${s}.edition_subscribers (
    id bigserial PRIMARY KEY,
    pub_slug text NOT NULL,
    issue text NOT NULL,
    first_name text NOT NULL,
    email text NOT NULL,
    postal_code text NOT NULL,
    fsa text NOT NULL,
    consent_at timestamptz NOT NULL DEFAULT now(),
    source_qr text,
    br_click text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    is_test boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS edition_subscribers_pub_email ON ${s}.edition_subscribers (pub_slug, email)`,
  `CREATE INDEX IF NOT EXISTS edition_subscribers_pub_issue ON ${s}.edition_subscribers (pub_slug, issue)`,
  `CREATE INDEX IF NOT EXISTS edition_subscribers_pub_fsa ON ${s}.edition_subscribers (pub_slug, fsa)`,
  // Anonymous edition survey tables (additive only; mirrors scripts/sql/2026-12-24-edition-survey.sql and 2026-12-24-edition-survey-v2.sql).
  `CREATE TABLE IF NOT EXISTS ${s}.edition_survey_responses (
    id bigserial PRIMARY KEY,
    survey_id text NOT NULL,
    version integer NOT NULL DEFAULT 1,
    submission_id text NOT NULL UNIQUE,
    postal_prefix text NOT NULL,
    profile text NOT NULL,
    answers jsonb NOT NULL DEFAULT '{}'::jsonb,
    write_ins jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_test boolean NOT NULL DEFAULT false,
    created_day date NOT NULL DEFAULT CURRENT_DATE)`,
  `ALTER TABLE ${s}.edition_survey_responses ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1`,
  `ALTER TABLE ${s}.edition_survey_responses ADD COLUMN IF NOT EXISTS write_ins jsonb NOT NULL DEFAULT '{}'::jsonb`,
  `CREATE INDEX IF NOT EXISTS edition_survey_responses_survey_live ON ${s}.edition_survey_responses (survey_id) WHERE is_test = false`,
  `CREATE INDEX IF NOT EXISTS edition_survey_responses_survey_version_live ON ${s}.edition_survey_responses (survey_id, version) WHERE is_test = false`,
  `CREATE TABLE IF NOT EXISTS ${s}.edition_survey_unlocks (
    id bigserial PRIMARY KEY,
    survey_id text NOT NULL,
    first_name text NOT NULL,
    last_name text,
    email text NOT NULL,
    postal_code text NOT NULL,
    fsa text NOT NULL,
    opt_in boolean NOT NULL DEFAULT false,
    consent_at timestamptz,
    results_token_hash text NOT NULL,
    is_test boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (survey_id, email))`,
  `CREATE INDEX IF NOT EXISTS edition_survey_unlocks_token ON ${s}.edition_survey_unlocks (survey_id, results_token_hash)`,
  // Lightweight anonymous edition reader interactions (Blind Table ballot, Ask After Nine, nominations).
  `CREATE TABLE IF NOT EXISTS ${s}.edition_reader_notes (
    id bigserial PRIMARY KEY,
    pub_slug text NOT NULL,
    issue text NOT NULL,
    kind text NOT NULL,
    topic text,
    choice text,
    message text,
    postal_prefix text,
    is_test boolean NOT NULL DEFAULT false,
    created_day date NOT NULL DEFAULT CURRENT_DATE)`,
  `CREATE INDEX IF NOT EXISTS edition_reader_notes_pub_kind ON ${s}.edition_reader_notes (pub_slug, issue, kind) WHERE is_test = false`,
  // Privacy-first aggregate edition web analytics (zero IP, email, name, UA, cookies, or survey answers).
  `CREATE TABLE IF NOT EXISTS ${s}.edition_analytics_events (
    id bigserial PRIMARY KEY,
    pub_slug text NOT NULL,
    issue text NOT NULL,
    event_name text NOT NULL,
    page_slug text,
    chapter smallint,
    question_id text,
    target_key text,
    ref_source text,
    is_test boolean NOT NULL DEFAULT false,
    created_day date NOT NULL DEFAULT CURRENT_DATE)`,
  `ALTER TABLE ${s}.edition_analytics_events ADD COLUMN IF NOT EXISTS question_id text`,
  `CREATE INDEX IF NOT EXISTS edition_analytics_events_pub_day ON ${s}.edition_analytics_events (pub_slug, issue, created_day, event_name) WHERE is_test = false`,
];

let ready: Promise<void> | null = null;
export async function db(): Promise<Queryable> {
  const p = await pool();
  ready ??= (async () => {
    for (const stmt of DDL(S())) await p.query(stmt);
  })().catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  await refreshInventory(p);
  return p;
}

const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const date = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string));
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v.startsWith("{") ? v.slice(1, -1).split(",").filter(Boolean) : []);

function toCampaign(r: Record<string, unknown>): Campaign {
  return {
    id: String(r.id), accountEmail: String(r.account_email), brand: String(r.brand), category: (r.category as string) ?? null,
    orderRef: (r.order_ref as string) ?? null, orderKind: (r.order_kind as string) ?? null, seller: r.seller === "scale" ? "scale" : "birch", internal: Boolean(r.internal), referrer: (r.referrer as string) ?? null, referrerQr: (r.referrer_qr as string) ?? null, referrerSite: (r.referrer_site as string) ?? null, currency: r.currency === "cad" ? "cad" : "usd",
    budgetMicros: num(r.budget_micros), spentMicros: num(r.spent_micros), pricing: r.pricing === "cpc" ? "cpc" : "cpm",
    primaryPlacement: String(r.primary_placement) as Placement, hubs: arr(r.hubs), allowSubstitute: Boolean(r.allow_substitute),
    rateMultiplierBps: num(r.rate_multiplier_bps), flightStart: date(r.flight_start), flightEnd: date(r.flight_end),
    status: String(r.status) as CampaignStatus, clickUrl: (r.click_url as string) ?? null, freqCapPerDay: num(r.freq_cap_per_day),
    clickWindowDays: num(r.click_window_days), viewWindowDays: num(r.view_window_days), exclusive: Boolean(r.exclusive),
    isTest: Boolean(r.is_test), notes: (r.notes as string) ?? null, createdAt: new Date(String(r.created_at)),
    negotiatedCpmCents: r.negotiated_cpm_cents == null ? null : num(r.negotiated_cpm_cents), negotiatedCpcCents: r.negotiated_cpc_cents == null ? null : num(r.negotiated_cpc_cents),
    placementRates: normalizePlacementRates(r.placement_rates), commissionBps: r.commission_bps == null ? null : num(r.commission_bps),
  };
}

export async function audit(actor: string | null, action: string, target: string | null, detail?: string): Promise<void> {
  try {
    const p = await db();
    await p.query(`INSERT INTO ${S()}.ad_audit (actor, action, target, detail) VALUES ($1,$2,$3,$4)`, [actor, action, target, detail?.slice(0, 2000) ?? null]);
  } catch {
    /* audit never blocks the action */
  }
}

export type NewCampaign = {
  accountEmail: string; brand: string; category?: string | null; orderRef?: string | null; orderKind?: string | null;
  currency?: "usd" | "cad"; budgetMicros: number; pricing?: Pricing; primaryPlacement?: Placement; hubs?: string[];
  allowSubstitute?: boolean; rateMultiplierBps?: number; clickUrl?: string | null; clickWindowDays?: number; exclusive?: boolean; isTest?: boolean; notes?: string | null; actor?: string | null; seller?: "birch" | "scale"; internal?: boolean;
};

/** Idempotent per order_ref: a repeat (webhook retry) returns the existing campaign and adds no second credit. */
export async function createCampaign(n: NewCampaign): Promise<{ campaign: Campaign; created: boolean }> {
  const p = await db();
  if (n.orderRef) {
    const { rows } = await p.query(`SELECT * FROM ${S()}.ad_campaigns WHERE order_ref = $1`, [n.orderRef]);
    if (rows[0]) return { campaign: toCampaign(rows[0]), created: false };
  }
  // Publication campaigns always enforce a 30-day attribution window (never the 7-day default).
  const clickWindowDays = isPublicationCampaign(n)
    ? Math.max(PUBLICATION_CLICK_WINDOW_DAYS, n.clickWindowDays ?? PUBLICATION_CLICK_WINDOW_DAYS)
    : (n.clickWindowDays ?? AD_DEFAULTS.clickWindowDays);
  const { rows } = await p.query(
    `INSERT INTO ${S()}.ad_campaigns (account_email, brand, category, order_ref, order_kind, currency, budget_micros, pricing, primary_placement, hubs,
      allow_substitute, rate_multiplier_bps, click_url, click_window_days, exclusive, is_test, notes, seller, internal)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) ON CONFLICT DO NOTHING RETURNING *`,
    [n.accountEmail.trim().toLowerCase(), n.brand.slice(0, 160), n.category ?? null, n.orderRef ?? null, n.orderKind ?? null, n.currency ?? "usd",
      Math.max(0, Math.round(n.budgetMicros)), n.pricing ?? "cpm", n.primaryPlacement ?? "post_purchase", n.hubs ?? [], n.allowSubstitute ?? true,
      n.rateMultiplierBps ?? 10_000, n.clickUrl ?? null, clickWindowDays, n.exclusive ?? false, n.isTest ?? false, n.notes ?? null, n.seller === "scale" ? "scale" : "birch", n.internal === true],
  );
  if (!rows[0]) {
    const again = await p.query(`SELECT * FROM ${S()}.ad_campaigns WHERE order_ref = $1`, [n.orderRef]);
    return { campaign: toCampaign(again.rows[0]!), created: false };
  }
  const c = toCampaign(rows[0]);
  await p.query(
    `INSERT INTO ${S()}.ad_ledger (campaign_id, kind, bucket, amount_micros, currency, note, actor, is_test) VALUES ($1,'credit',$2,$3,$4,$5,$6,$7) ON CONFLICT (bucket) DO NOTHING`,
    [c.id, `credit:${c.id}:open`, c.budgetMicros, c.currency, n.orderKind ? `Media credit from ${n.orderKind}${n.orderRef ? ` (${n.orderRef})` : ""}` : "Media credit", n.actor ?? "system", c.isTest],
  );
  await audit(n.actor ?? "system", "campaign.create", c.id, `${c.brand} ${c.budgetMicros}`);
  return { campaign: c, created: true };
}

export async function getCampaign(id: string): Promise<Campaign | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_campaigns WHERE id = $1`, [id]);
  return rows[0] ? toCampaign(rows[0]) : null;
}

export async function listCampaigns(opts: { email?: string; includeTest?: boolean } = {}): Promise<Campaign[]> {
  const p = await db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.email) {
    params.push(opts.email.trim().toLowerCase());
    where.push(`account_email = $${params.length}`);
  }
  if (opts.includeTest === false) where.push("is_test = false");
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_campaigns ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 500`, params);
  return rows.map(toCampaign);
}

export type CampaignPatch = Partial<Pick<Campaign, "status" | "brand" | "category" | "pricing" | "primaryPlacement" | "hubs" | "allowSubstitute" | "rateMultiplierBps" | "flightStart" | "flightEnd" | "clickUrl" | "freqCapPerDay" | "clickWindowDays" | "viewWindowDays" | "exclusive" | "notes" | "seller" | "internal">>;
const COLS: Record<keyof CampaignPatch, string> = {
  status: "status", brand: "brand", category: "category", pricing: "pricing", primaryPlacement: "primary_placement", hubs: "hubs",
  allowSubstitute: "allow_substitute", rateMultiplierBps: "rate_multiplier_bps", flightStart: "flight_start", flightEnd: "flight_end",
  clickUrl: "click_url", freqCapPerDay: "freq_cap_per_day", clickWindowDays: "click_window_days", viewWindowDays: "view_window_days",
  exclusive: "exclusive", notes: "notes", seller: "seller", internal: "internal",
};
export async function updateCampaign(id: string, patch: CampaignPatch, actor: string): Promise<Campaign | null> {
  const p = await db();
  let nextPatch = patch;
  if (patch.hubs !== undefined || patch.clickWindowDays !== undefined) {
    const existing = await getCampaign(id);
    if (existing) {
      const hubs = patch.hubs ?? existing.hubs;
      if (isPublicationCampaign({ hubs, orderKind: existing.orderKind })) {
        const cw = patch.clickWindowDays ?? existing.clickWindowDays;
        if (cw < PUBLICATION_CLICK_WINDOW_DAYS) {
          nextPatch = { ...patch, clickWindowDays: PUBLICATION_CLICK_WINDOW_DAYS };
        }
      }
    }
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of Object.entries(nextPatch)) {
    if (v === undefined) continue;
    params.push(v instanceof Date ? v.toISOString() : v);
    sets.push(`${COLS[k as keyof CampaignPatch]} = $${params.length}`);
  }
  if (sets.length === 0) return getCampaign(id);
  params.push(id);
  const { rows } = await p.query(`UPDATE ${S()}.ad_campaigns SET ${sets.join(", ")}, updated_at = now() WHERE id = $${params.length} RETURNING *`, params);
  await audit(actor, "campaign.update", id, JSON.stringify(nextPatch));
  return rows[0] ? toCampaign(rows[0]) : null;
}

export type RateLogLine = { id: number; campaignId: string; at: Date; actor: string; note: string | null; before: string; after: string };

const ratesOf = (c: Campaign): RatesInput => ({ negotiatedCpmCents: c.negotiatedCpmCents ?? null, negotiatedCpcCents: c.negotiatedCpcCents ?? null, placementRates: c.placementRates ?? null, commissionBps: c.commissionBps ?? null });

/**
 * Set a campaign's negotiated rates and agency commission (the whole set; null clears). Applies to delivery from now on:
 * nothing already charged is touched, because every charge stores its own cost when it is billed. Logged with who and when.
 */
export async function setRates(id: string, input: RatesInput, actor: string, note?: string | null): Promise<{ campaign: Campaign; changed: boolean } | null> {
  const r: RatesInput = { ...input, placementRates: normalizePlacementRates(input.placementRates) };
  const before = await getCampaign(id);
  if (!before) return null;
  const was = ratesOf(before);
  if (JSON.stringify(was) === JSON.stringify(r)) return { campaign: before, changed: false };
  const p = await db();
  const { rows } = await p.query(
    `UPDATE ${S()}.ad_campaigns SET negotiated_cpm_cents = $2, negotiated_cpc_cents = $3, placement_rates = $4::jsonb, commission_bps = $5, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, r.negotiatedCpmCents, r.negotiatedCpcCents, r.placementRates ? JSON.stringify(r.placementRates) : null, r.commissionBps],
  );
  if (!rows[0]) return null;
  await p.query(`INSERT INTO ${S()}.ad_rate_log (campaign_id, actor, note, before, after) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb)`, [id, actor, note?.slice(0, 300) ?? null, JSON.stringify(was), JSON.stringify(r)]);
  await audit(actor, "campaign.rates", id, `${describeRates(was)} → ${describeRates(r)}${note ? ` (${note})` : ""}`);
  return { campaign: toCampaign(rows[0]), changed: true };
}

export async function listRateLog(campaignIds: string[], limit = 400): Promise<Map<string, RateLogLine[]>> {
  const out = new Map<string, RateLogLine[]>();
  if (campaignIds.length === 0) return out;
  const p = await db();
  const { rows } = await p.query(`SELECT id, campaign_id, at, actor, note, before, after FROM ${S()}.ad_rate_log WHERE campaign_id = ANY($1::uuid[]) ORDER BY at DESC, id DESC LIMIT ${Math.max(1, Math.min(2000, limit))}`, [campaignIds]);
  const parse = (v: unknown): RatesInput => {
    const o = (typeof v === "string" ? JSON.parse(v) : v ?? {}) as Partial<RatesInput>;
    return { negotiatedCpmCents: o.negotiatedCpmCents ?? null, negotiatedCpcCents: o.negotiatedCpcCents ?? null, placementRates: normalizePlacementRates(o.placementRates), commissionBps: o.commissionBps ?? null };
  };
  for (const r of rows) {
    const line: RateLogLine = { id: num(r.id), campaignId: String(r.campaign_id), at: new Date(String(r.at)), actor: String(r.actor), note: (r.note as string) ?? null, before: describeRates(parse(r.before)), after: describeRates(parse(r.after)) };
    out.set(line.campaignId, [...(out.get(line.campaignId) ?? []), line]);
  }
  return out;
}

/** Top up / adjust credit with a ledger line. Budget can never drop below what is already spent. */
export async function adjustBudget(id: string, deltaMicros: number, note: string, actor: string): Promise<Campaign | null> {
  const p = await db();
  const { rows } = await p.query(
    `UPDATE ${S()}.ad_campaigns SET budget_micros = budget_micros + $2, updated_at = now() WHERE id = $1 AND budget_micros + $2 >= spent_micros RETURNING *`,
    [id, Math.round(deltaMicros)],
  );
  if (!rows[0]) return null;
  const c = toCampaign(rows[0]);
  await p.query(`INSERT INTO ${S()}.ad_ledger (campaign_id, kind, amount_micros, currency, note, actor, is_test) VALUES ($1,'adjust',$2,$3,$4,$5,$6)`, [id, Math.round(deltaMicros), c.currency, note.slice(0, 300), actor, c.isTest]);
  await audit(actor, "campaign.budget", id, `${deltaMicros} ${note}`);
  return c;
}

/* --------------------------------------------------------------------------------------------- creatives */
export type Creative = {
  id: string; campaignId: string; mime: string; width: number; height: number; bytes: number; alt: string; status: "pending" | "approved" | "rejected"; uploadedBy: string | null; createdAt: Date;
  reviewNote?: string | null; sourceRef?: string | null; kind?: "image" | "video"; format?: string | null; durationMs?: number | null; headline?: string | null; cta?: string | null; warnings?: string[];
};
const CR_COLS = "id, campaign_id, mime, width, height, bytes, alt, status, uploaded_by, created_at, review_note, source_ref, kind, format, duration_ms, headline, cta, warnings";
const toCreative = (r: Record<string, unknown>): Creative => ({
  id: String(r.id), campaignId: String(r.campaign_id), mime: String(r.mime), width: num(r.width), height: num(r.height), bytes: num(r.bytes),
  alt: String(r.alt ?? ""), status: String(r.status) as Creative["status"], uploadedBy: (r.uploaded_by as string) ?? null, createdAt: new Date(String(r.created_at)),
  reviewNote: (r.review_note as string) ?? null, sourceRef: (r.source_ref as string) ?? null,
  kind: r.kind === "video" ? "video" : "image", format: (r.format as string) ?? null, durationMs: r.duration_ms == null ? null : num(r.duration_ms),
  headline: (r.headline as string) ?? null, cta: (r.cta as string) ?? null, warnings: r.warnings ? String(r.warnings).split("\n").filter(Boolean) : [],
});

export async function addCreative(c: {
  campaignId: string; mime: string; width: number; height: number; data: Buffer; alt: string; uploadedBy: string; status?: Creative["status"]; sourceRef?: string | null;
  kind?: "image" | "video"; format?: string | null; durationMs?: number | null; headline?: string | null; cta?: string | null; warnings?: string[];
}): Promise<Creative> {
  const p = await db();
  const { rows } = await p.query(
    `INSERT INTO ${S()}.ad_creatives (campaign_id, mime, width, height, bytes, data, alt, status, uploaded_by, source_ref, kind, format, duration_ms, headline, cta, warnings) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING ${CR_COLS}`,
    [c.campaignId, c.mime, c.width, c.height, c.data.length, c.data, c.alt.slice(0, 200), c.status ?? "pending", c.uploadedBy, c.sourceRef ?? null, c.kind ?? "image", c.format ?? null, c.durationMs ?? null, c.headline ?? null, c.cta ?? null, c.warnings?.length ? c.warnings.join("\n") : null],
  );
  await audit(c.uploadedBy, "creative.add", String(rows[0]!.id), `${c.campaignId}${c.format ? ` ${c.format}` : ""}`);
  return toCreative(rows[0]!);
}

export async function getCreative(id: string): Promise<(Creative & { accountEmail: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT ${CR_COLS.split(", ").map((c) => `cr.${c}`).join(", ")}, c.account_email FROM ${S()}.ad_creatives cr JOIN ${S()}.ad_campaigns c ON c.id = cr.campaign_id WHERE cr.id = $1`, [id]);
  return rows[0] ? { ...toCreative(rows[0]), accountEmail: String(rows[0].account_email) } : null;
}

/* Responsive variants (WebP / AVIF) and video posters, made by the uploader's browser and checked by creativeSpec.checkVariant. */
export type CreativeVariant = { id: string; creativeId: string; role: string; mime: string; width: number; height: number; bytes: number };
const toVariant = (r: Record<string, unknown>): CreativeVariant => ({ id: String(r.id), creativeId: String(r.creative_id), role: String(r.role), mime: String(r.mime), width: num(r.width), height: num(r.height), bytes: num(r.bytes) });

export async function addVariant(v: { creativeId: string; role: string; mime: string; width: number; height: number; data: Buffer; actor: string }): Promise<CreativeVariant> {
  const p = await db();
  // One file per role + width; a poster replaces the previous poster.
  if (v.role === "poster") await p.query(`DELETE FROM ${S()}.ad_creative_variants WHERE creative_id = $1 AND role = 'poster'`, [v.creativeId]);
  else await p.query(`DELETE FROM ${S()}.ad_creative_variants WHERE creative_id = $1 AND role = $2 AND width = $3`, [v.creativeId, v.role, v.width]);
  const { rows } = await p.query(
    `INSERT INTO ${S()}.ad_creative_variants (creative_id, role, mime, width, height, bytes, data, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, creative_id, role, mime, width, height, bytes`,
    [v.creativeId, v.role, v.mime, v.width, v.height, v.data.length, v.data, v.actor],
  );
  await audit(v.actor, "creative.variant", v.creativeId, `${v.role} ${v.width}x${v.height}`);
  return toVariant(rows[0]!);
}

export async function listVariants(creativeIds: string[]): Promise<CreativeVariant[]> {
  const ids = creativeIds.filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) return [];
  const p = await db();
  const { rows } = await p.query(`SELECT id, creative_id, role, mime, width, height, bytes FROM ${S()}.ad_creative_variants WHERE creative_id = ANY($1::uuid[]) ORDER BY role, width`, [ids]);
  return rows.map(toVariant);
}

export async function variantData(id: string): Promise<{ mime: string; data: Buffer; status: string; accountEmail: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT v.mime, v.data, cr.status, c.account_email FROM ${S()}.ad_creative_variants v JOIN ${S()}.ad_creatives cr ON cr.id = v.creative_id JOIN ${S()}.ad_campaigns c ON c.id = cr.campaign_id WHERE v.id = $1`, [id]);
  const r = rows[0];
  return r ? { mime: String(r.mime), data: Buffer.from(r.data as Buffer), status: String(r.status), accountEmail: String(r.account_email) } : null;
}

export async function listCreatives(opts: { campaignId?: string; status?: Creative["status"] } = {}): Promise<Creative[]> {
  const p = await db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.campaignId) {
    params.push(opts.campaignId);
    where.push(`campaign_id = $${params.length}`);
  }
  if (opts.status) {
    params.push(opts.status);
    where.push(`status = $${params.length}`);
  }
  const { rows } = await p.query(`SELECT ${CR_COLS} FROM ${S()}.ad_creatives ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 500`, params);
  return rows.map(toCreative);
}

export async function creativeData(id: string): Promise<{ mime: string; data: Buffer; status: string; campaignId: string; accountEmail: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT cr.mime, cr.data, cr.status, cr.campaign_id, c.account_email FROM ${S()}.ad_creatives cr JOIN ${S()}.ad_campaigns c ON c.id = cr.campaign_id WHERE cr.id = $1`, [id]);
  const r = rows[0];
  if (!r) return null;
  const raw = r.data as Buffer | Uint8Array;
  return { mime: String(r.mime), data: Buffer.from(raw), status: String(r.status), campaignId: String(r.campaign_id), accountEmail: String(r.account_email) };
}

/** Creative plus whether its campaign is a TEST campaign (QA approval guard). */
export async function creativeTestFlag(id: string): Promise<{ isTest: boolean } | null> {
  const p = await db();
  const { rows } = await p.query(`SELECT c.is_test FROM ${S()}.ad_creatives cr JOIN ${S()}.ad_campaigns c ON c.id = cr.campaign_id WHERE cr.id::text = $1`, [id]);
  return rows[0] ? { isTest: Boolean(rows[0].is_test) } : null;
}
/** Backfill a format for a creative uploaded before (or outside) the format table. Only sets it when empty. */
export async function setCreativeFormatIfEmpty(id: string, format: string, actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`UPDATE ${S()}.ad_creatives SET format = $2 WHERE id::text = $1 AND format IS NULL RETURNING id`, [id, format]);
  if (rows.length) await audit(actor, "creative.format", id, format);
  return rows.length > 0;
}
export async function setCreativeAlt(id: string, alt: string, actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`UPDATE ${S()}.ad_creatives SET alt = $2 WHERE id::text = $1 RETURNING id`, [id, alt]);
  if (rows.length) await audit(actor, "creative.alt", id, alt);
  return rows.length > 0;
}
/** True the first time a key is claimed (audit-backed one-shot for replays and one-off sends). */
/** The campaign a paid Checkout Session opened (order_ref = session id), or null. */
export async function campaignByOrderRef(orderRef: string): Promise<Campaign | null> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_campaigns WHERE order_ref = $1`, [orderRef]);
  return rows[0] ? toCampaign(rows[0]) : null;
}
/** Give a claimOnce key back (the guarded step failed, so a later replay may try again). */
export async function releaseOnce(key: string): Promise<void> {
  const p = await db();
  await p.query(`DELETE FROM ${S()}.ad_once WHERE key = $1`, [key]);
}
export async function claimOnce(key: string, actor: string): Promise<boolean> {
  const p = await db();
  await p.query(`CREATE TABLE IF NOT EXISTS ${S()}.ad_once (key text PRIMARY KEY, actor text, at timestamptz NOT NULL DEFAULT now())`);
  const { rows } = await p.query(`INSERT INTO ${S()}.ad_once (key, actor) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key`, [key, actor]);
  return rows.length > 0;
}
/** Splash reservation fields for the replay's buyer confirmation (public schema table). */
export async function reservationForConfirmation(id: string): Promise<{ email: string; offerKey: string; brandName: string | null; amountCents: number; currency: string } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT email, offer_key, brand_name, amount_cents, currency FROM public.splash_ad_reservations WHERE id = $1`, [id]);
  const r = rows[0];
  return r ? { email: String(r.email).toLowerCase(), offerKey: String(r.offer_key), brandName: (r.brand_name as string) ?? null, amountCents: num(r.amount_cents), currency: String(r.currency) } : null;
}
export type HubServing = { hub: string; enabled: boolean; approvedBy: string; actor: string; note: string | null; at: Date };
let hubServingCache: { at: number; map: Map<string, HubServing> } | null = null;
export function resetHubServingCache(): void { hubServingCache = null; }
/** Latest switch per hub. Missing = OFF. */
export async function hubServing(): Promise<Map<string, HubServing>> {
  if (hubServingCache && Date.now() - hubServingCache.at < 15_000) return hubServingCache.map;
  const p = await db();
  const { rows } = await p.query(`SELECT DISTINCT ON (hub) * FROM ${S()}.ad_hub_serving ORDER BY hub, at DESC, id DESC`);
  const map = new Map<string, HubServing>(rows.map((r) => [String(r.hub), { hub: String(r.hub), enabled: Boolean(r.enabled), approvedBy: String(r.approved_by), actor: String(r.actor), note: (r.note as string) ?? null, at: new Date(String(r.at)) }]));
  hubServingCache = { at: Date.now(), map };
  return map;
}
export async function hubServingEnabled(hub: string): Promise<boolean> {
  return (await hubServing()).get(hub)?.enabled === true;
}
export async function setHubServing(hub: string, enabled: boolean, approvedBy: "Randy" | "Jon", actor: string, note: string | null): Promise<void> {
  const p = await db();
  await p.query(`INSERT INTO ${S()}.ad_hub_serving (hub, enabled, approved_by, actor, note) VALUES ($1,$2,$3,$4,$5)`, [hub, enabled, approvedBy, actor, note]);
  hubServingCache = null;
  await audit(actor, enabled ? "hub.serving_on" : "hub.serving_off", hub, `approved by ${approvedBy}${note ? ` · ${note}` : ""}`);
}
export async function setCreativeStatus(id: string, status: Creative["status"], actor: string, note: string | null = null): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`UPDATE ${S()}.ad_creatives SET status = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4 WHERE id = $1 RETURNING id`, [id, status, actor, note]);
  await audit(actor, `creative.${status}`, id, note ?? undefined);
  return rows.length > 0;
}

/* --------------------------------------------------------------------------------------------- serving */
/** Active campaigns with their approved creatives (decisioning input). */
export async function servableCandidates(now = new Date()): Promise<Array<{ campaign: Campaign; creativeIds: string[]; creativeFormats: string[] }>> {
  const p = await db();
  const { rows } = await p.query(
    `SELECT c.*, COALESCE(array_agg(cr.id::text) FILTER (WHERE cr.id IS NOT NULL), '{}') AS creative_ids,
            COALESCE(array_agg(COALESCE(cr.format, '-')) FILTER (WHERE cr.id IS NOT NULL), '{}') AS creative_formats
       FROM ${S()}.ad_campaigns c LEFT JOIN ${S()}.ad_creatives cr ON cr.campaign_id = c.id AND cr.status = 'approved'
      WHERE c.status = 'active' AND c.flight_start <= $1 AND c.flight_end > $1 AND c.spent_micros < c.budget_micros
      GROUP BY c.id`,
    [now.toISOString()],
  );
  return rows.map((r) => ({ campaign: toCampaign(r), creativeIds: arr(r.creative_ids), creativeFormats: arr(r.creative_formats) }));
}

export async function viewsTodayFor(vidHash: string, campaignIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!vidHash || campaignIds.length === 0) return out;
  const p = await db();
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  const { rows } = await p.query(
    `SELECT campaign_id::text AS id, count(*)::int AS n FROM ${S()}.ad_events WHERE vid_hash = $1 AND kind = 'view' AND at >= $2 AND campaign_id = ANY($3::uuid[]) GROUP BY campaign_id`,
    [vidHash, since.toISOString(), campaignIds],
  );
  for (const r of rows) out.set(String(r.id), num(r.n));
  return out;
}

export type AdEvent = {
  kind: "serve" | "view" | "click" | "conv" | "qr_scan" | "qr_request"; campaignId?: string | null; creativeId?: string | null; slotKey?: string | null; eligibility?: string | null;
  vidHash?: string | null; dedupeKey?: string | null; clickId?: string | null; qrCode?: string | null; valueMicros?: number | null; currency?: string | null;
  attributedVia?: string | null; isTest: boolean; at?: Date;
};

/** Insert one event. Returns its id, or null when the dedupe key was already used (a repeat beacon or click). */
export async function insertEvent(e: AdEvent): Promise<number | null> {
  const p = await db();
  const slot = e.slotKey ? findSlot(e.slotKey) : null;
  const { rows } = await p.query(
    `INSERT INTO ${S()}.ad_events (at, kind, campaign_id, creative_id, slot_key, hub, placement, eligibility, vid_hash, dedupe_key, click_id, qr_code, value_micros, currency, attributed_via, is_test)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    [(e.at ?? new Date()).toISOString(), e.kind, e.campaignId ?? null, e.creativeId ?? null, e.slotKey ?? null, slot?.hub ?? null, slot?.placement ?? null, e.eligibility ?? null,
      e.vidHash ?? null, e.dedupeKey ?? null, e.clickId ?? null, e.qrCode ?? null, e.valueMicros ?? null, e.currency ?? null, e.attributedVia ?? null, e.isTest],
  );
  return rows[0] ? num(rows[0].id) : null;
}

/**
 * Charge one billable event. Atomic: succeeds only while spent + cost stays within the budget (never overspends).
 * On success the event row gets its cost and the hourly ledger line for that slot is incremented.
 */
export async function chargeEvent(eventId: number, c: Campaign, slotKey: string, costMicros: number, at = new Date()): Promise<boolean> {
  if (costMicros <= 0) return false;
  const p = await db();
  const { rows } = await p.query(
    `UPDATE ${S()}.ad_campaigns SET spent_micros = spent_micros + $2, updated_at = now() WHERE id = $1 AND spent_micros + $2 <= budget_micros RETURNING spent_micros, budget_micros`,
    [c.id, costMicros],
  );
  if (!rows[0]) return false;
  await p.query(`UPDATE ${S()}.ad_events SET cost_micros = $2 WHERE id = $1`, [eventId, costMicros]);
  const hour = new Date(at);
  hour.setUTCMinutes(0, 0, 0);
  const slot = findSlot(slotKey);
  await p.query(
    `INSERT INTO ${S()}.ad_ledger AS l (campaign_id, at, kind, bucket, slot_key, partner, units, amount_micros, currency, note, actor, is_test, channel)
     VALUES ($1,$2,'charge',$3,$4,$5,1,$6,$7,$8,'engine',$9,$10)
     ON CONFLICT (bucket) DO UPDATE SET units = l.units + 1, amount_micros = l.amount_micros + EXCLUDED.amount_micros`,
    [c.id, hour.toISOString(), `charge:${c.id}:${hour.toISOString()}:${slotKey}:${c.pricing}`, slotKey, slot?.partner || null, -costMicros, c.currency,
      `${c.pricing === "cpm" ? "Viewable impressions" : "Clicks"} on ${slot?.label ?? slotKey} (hourly)`, c.isTest, channelOf(c.seller, c.internal)],
  );
  // Fully spent: close the campaign so it stops being a candidate.
  if (num(rows[0].spent_micros) >= num(rows[0].budget_micros)) {
    await p.query(`UPDATE ${S()}.ad_campaigns SET status = 'completed', updated_at = now() WHERE id = $1 AND status = 'active'`, [c.id]);
  }
  return true;
}

export async function findClick(clickId: string): Promise<{ campaignId: string; at: Date; slotKey: string | null; isTest: boolean; kind: "click" | "qr_scan"; qrCode: string | null } | null> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(clickId)) return null;
  const p = await db();
  const { rows } = await p.query(
    `SELECT campaign_id, at, slot_key, is_test, kind, qr_code FROM ${S()}.ad_events
      WHERE click_id = $1 AND kind IN ('click', 'qr_scan') AND campaign_id IS NOT NULL ORDER BY at DESC LIMIT 1`,
    [clickId],
  );
  const r = rows[0];
  return r
    ? {
        campaignId: String(r.campaign_id),
        at: new Date(String(r.at)),
        slotKey: (r.slot_key as string) ?? null,
        isTest: Boolean(r.is_test),
        kind: r.kind === "qr_scan" ? "qr_scan" : "click",
        qrCode: (r.qr_code as string) ?? null,
      }
    : null;
}

export async function findQrScanByClickId(clickId: string): Promise<{ qrCode: string; campaignId: string | null; slotKey: string | null; at: Date; isTest: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(clickId)) return null;
  const p = await db();
  const { rows } = await p.query(
    `SELECT qr_code, campaign_id, slot_key, at, is_test FROM ${S()}.ad_events
      WHERE click_id = $1 AND kind = 'qr_scan' AND qr_code IS NOT NULL ORDER BY at DESC LIMIT 1`,
    [clickId],
  );
  const r = rows[0];
  return r
    ? {
        qrCode: String(r.qr_code),
        campaignId: r.campaign_id ? String(r.campaign_id) : null,
        slotKey: (r.slot_key as string) ?? null,
        at: new Date(String(r.at)),
        isTest: Boolean(r.is_test),
      }
    : null;
}

export async function findViews(dedupeKeys: string[]): Promise<Array<{ campaignId: string; at: Date; slotKey: string | null; isTest: boolean }>> {
  if (dedupeKeys.length === 0) return [];
  const p = await db();
  const { rows } = await p.query(`SELECT campaign_id, at, slot_key, is_test FROM ${S()}.ad_events WHERE kind = 'view' AND dedupe_key = ANY($1::text[]) ORDER BY at DESC`, [dedupeKeys]);
  return rows.map((r) => ({ campaignId: String(r.campaign_id), at: new Date(String(r.at)), slotKey: (r.slot_key as string) ?? null, isTest: Boolean(r.is_test) }));
}

/* --------------------------------------------------------------------------------------------- reporting (aggregate only) */
export type Totals = { serves: number; views: number; clicks: number; convs: number; convValueMicros: number; spendMicros: number };
const emptyTotals = (): Totals => ({ serves: 0, views: 0, clicks: 0, convs: 0, convValueMicros: 0, spendMicros: 0 });
function fold(rows: Array<Record<string, unknown>>, key: (r: Record<string, unknown>) => string): Map<string, Totals> {
  const m = new Map<string, Totals>();
  for (const r of rows) {
    const k = key(r);
    const t = m.get(k) ?? emptyTotals();
    const n = num(r.n);
    if (r.kind === "serve") t.serves += n;
    if (r.kind === "view") t.views += n;
    if (r.kind === "click") t.clicks += n;
    if (r.kind === "conv") {
      t.convs += n;
      t.convValueMicros += num(r.v);
    }
    t.spendMicros += num(r.cost);
    m.set(k, t);
  }
  return m;
}

export async function totalsByCampaign(ids: string[] | "all", sinceDays = 400): Promise<Map<string, Totals>> {
  const p = await db();
  const since = new Date(Date.now() - sinceDays * 864e5).toISOString();
  const { rows } = await p.query(
    `SELECT campaign_id::text AS c, kind, count(*)::int AS n, COALESCE(sum(cost_micros),0)::bigint AS cost, COALESCE(sum(value_micros),0)::bigint AS v
       FROM ${S()}.ad_events WHERE at >= $1 AND campaign_id IS NOT NULL ${ids === "all" ? "" : "AND campaign_id = ANY($2::uuid[])"} GROUP BY campaign_id, kind`,
    ids === "all" ? [since] : [since, ids],
  );
  return fold(rows, (r) => String(r.c));
}

export async function dailyFor(ids: string[], days = 30): Promise<Array<{ day: string } & Totals>> {
  if (ids.length === 0) return [];
  const p = await db();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const { rows } = await p.query(
    `SELECT to_char(date_trunc('day', at), 'YYYY-MM-DD') AS d, kind, count(*)::int AS n, COALESCE(sum(cost_micros),0)::bigint AS cost, COALESCE(sum(value_micros),0)::bigint AS v
       FROM ${S()}.ad_events WHERE at >= $1 AND campaign_id = ANY($2::uuid[]) GROUP BY 1, kind ORDER BY 1`,
    [since, ids],
  );
  const m = fold(rows, (r) => String(r.d));
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, t]) => ({ day, ...t }));
}

export async function bySlotFor(ids: string[] | "all", days = 30, includeTest = true): Promise<Map<string, Totals>> {
  const p = await db();
  const since = new Date(Date.now() - days * 864e5).toISOString();
  const params: unknown[] = [since];
  let filter = "";
  if (ids !== "all") {
    params.push(ids);
    filter += ` AND campaign_id = ANY($${params.length}::uuid[])`;
  }
  if (!includeTest) filter += " AND is_test = false";
  const { rows } = await p.query(
    `SELECT COALESCE(slot_key,'-') AS s, kind, count(*)::int AS n, COALESCE(sum(cost_micros),0)::bigint AS cost, COALESCE(sum(value_micros),0)::bigint AS v
       FROM ${S()}.ad_events WHERE at >= $1 ${filter} GROUP BY 1, kind`,
    params,
  );
  return fold(rows, (r) => String(r.s));
}

export type LedgerLine = { id: number; campaignId: string; at: Date; kind: string; slotKey: string | null; partner: string | null; units: number; amountMicros: number; currency: string; note: string | null; actor: string | null; isTest: boolean };
export async function ledger(opts: { campaignId?: string; limit?: number } = {}): Promise<LedgerLine[]> {
  const p = await db();
  const params: unknown[] = [];
  let where = "";
  if (opts.campaignId) {
    params.push(opts.campaignId);
    where = `WHERE campaign_id = $1`;
  }
  params.push(opts.limit ?? 500);
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_ledger ${where} ORDER BY at DESC, id DESC LIMIT $${params.length}`, params);
  return rows.map((r) => ({
    id: num(r.id), campaignId: String(r.campaign_id), at: new Date(String(r.at)), kind: String(r.kind), slotKey: (r.slot_key as string) ?? null,
    partner: (r.partner as string) ?? null, units: num(r.units), amountMicros: num(r.amount_micros), currency: String(r.currency), note: (r.note as string) ?? null,
    actor: (r.actor as string) ?? null, isTest: Boolean(r.is_test),
  }));
}

/* --------------------------------------------------------------------------------------------- royalties */
export type RoyaltyRow = {
  partner: string; // payee key: hub partner name, "<hub>#transaction", or "rcpt:<recipient>@<hub>"
  kind: "hub" | "brokerage" | "commission"; label: string; hub: string; source: "ad" | "transaction" | "referral";
  month: string; currency: string; grossMicros: number; units: number; shareBps: number | null; payableMicros: number | null;
  status: "calculated" | "held" | "approved" | "paid"; heldReason: string | null; dueAt: Date | null;
  approvedBy: string | null; approvedAt: Date | null; overrideNote?: string | null; isTest?: boolean; batchId?: string | null; paidRef?: string | null; paidAt?: Date | null; paidBy?: string | null; payoutRef?: string | null;
};
/** retained = net remainder after the hub share; Birch also keeps override − recipients. */
export type MonthSummary = { month: string; currency: string; grossMicros: number; overrideMicros: number; recipientsMicros: number; hubMicros: number; retainedMicros: number; pendingMicros: number; byChannel?: MonthAgg["byChannel"] };
export type PayoutSettings = { cadence: "monthly" | "quarterly"; netDays: number };

const toRate = (r: Record<string, unknown>): RateRow => ({
  partner: (r.partner as string) ?? null, overrideBps: r.override_bps === null ? null : num(r.override_bps), hubBps: r.hub_bps === null ? null : num(r.hub_bps),
  tiers: Array.isArray(r.tiers) ? (r.tiers as Tier[]) : typeof r.tiers === "string" ? (JSON.parse(r.tiers) as Tier[]) : null, effectiveAt: new Date(String(r.effective_at)),
});
const toRecipient = (r: Record<string, unknown>): RecipientRow => ({
  rkey: String(r.rkey), name: String(r.name), kind: r.kind === "commission" ? "commission" : "brokerage", pctBps: num(r.pct_bps), scopePartner: (r.scope_partner as string) || null,
  scopeCampaign: (r.scope_campaign as string) || null, scopeReferrer: (r.scope_referrer as string) || null, basis: r.basis === "gross" ? "gross" : "pool", active: Boolean(r.active), payoutRef: (r.payout_ref as string) ?? null, effectiveAt: new Date(String(r.effective_at)),
});
export async function rateHistory(): Promise<Array<RateRow & { actor: string | null; note: string | null; id: number }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_rate_history ORDER BY effective_at DESC, id DESC`);
  return rows.map((r) => ({ ...toRate(r), actor: (r.actor as string) ?? null, note: (r.note as string) ?? null, id: num(r.id) }));
}
export async function recipientHistory(): Promise<Array<RecipientRow & { actor: string | null; id: number }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_override_recipients ORDER BY effective_at DESC, id DESC`);
  return rows.map((r) => ({ ...toRecipient(r), actor: (r.actor as string) ?? null, id: num(r.id) }));
}
export async function channelRateHistory(): Promise<Array<ChannelRateRow & { actor: string | null; note: string | null; id: number }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_channel_rates ORDER BY effective_at DESC, id DESC`);
  return rows
    .filter((r) => r.channel === "scale_direct" || r.channel === "internal")
    .map((r) => ({ channel: r.channel as ChannelRateRow["channel"], overrideBps: num(r.override_bps), effectiveAt: new Date(String(r.effective_at)), actor: (r.actor as string) ?? null, note: (r.note as string) ?? null, id: num(r.id) }));
}
export async function addChannelRate(r: ChannelRateRow & { note?: string | null }, actor: string): Promise<void> {
  const p = await db();
  await p.query(`INSERT INTO ${S()}.ad_channel_rates (channel, override_bps, effective_at, actor, note) VALUES ($1,$2,$3,$4,$5)`, [r.channel, r.overrideBps, r.effectiveAt.toISOString(), actor, r.note ?? null]);
  await audit(actor, "rate.channel", r.channel, `override=${r.overrideBps} effective=${r.effectiveAt.toISOString()}`);
}
export async function addRate(r: { partner: string | null; overrideBps: number | null; hubBps: number | null; tiers: Tier[] | null; effectiveAt: Date; note?: string | null }, actor: string): Promise<void> {
  const p = await db();
  await p.query(`INSERT INTO ${S()}.ad_rate_history (partner, override_bps, hub_bps, tiers, effective_at, actor, note) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [r.partner, r.overrideBps, r.hubBps, r.tiers && r.tiers.length ? JSON.stringify(r.tiers) : null, r.effectiveAt.toISOString(), actor, r.note ?? null]);
  await audit(actor, "rate.set", r.partner ?? "global", `override=${r.overrideBps ?? "inherit"} hub=${r.hubBps ?? "inherit"} tiers=${JSON.stringify(r.tiers ?? [])} effective=${r.effectiveAt.toISOString()}`);
}
export async function addRecipientVersion(r: RecipientRow, actor: string): Promise<void> {
  const p = await db();
  await p.query(`INSERT INTO ${S()}.ad_override_recipients (rkey, name, kind, pct_bps, scope_partner, scope_campaign, scope_referrer, basis, active, payout_ref, effective_at, actor) VALUES ($1,$2,$3,$4,$5,$6,$7,$12,$8,$9,$10,$11)`,
    [r.rkey, r.name, r.kind, r.pctBps, r.scopePartner, r.scopeCampaign, r.scopeReferrer ?? null, r.active, r.payoutRef, r.effectiveAt.toISOString(), actor, r.basis === "gross" ? "gross" : "pool"]);
  await audit(actor, "recipient.set", r.rkey, `${r.name} ${r.kind} ${r.pctBps / 100}% of ${r.basis === "gross" ? "sale" : "pool"} scope=${r.scopeReferrer ? `referrals by ${r.scopeReferrer}` : `${r.scopePartner ?? "all hubs"}/${r.scopeCampaign ?? "all campaigns"}`} active=${r.active} effective=${r.effectiveAt.toISOString()}`);
}
export async function purgeTestRecipient(rkey: string, actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`DELETE FROM ${S()}.ad_override_recipients WHERE rkey = $1 AND rkey LIKE 'qa-%' RETURNING id`, [rkey]);
  if (rows.length) await audit(actor, "recipient.purge_test", rkey);
  return rows.length > 0;
}
export async function gates(): Promise<Map<string, Gate & { updatedBy: string | null; updatedAt: Date | null }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_hub_gates`);
  return new Map(rows.map((r) => [String(r.partner), { live: Boolean(r.live), hasTransactions: Boolean(r.has_transactions), audienceActivated: Boolean(r.audience_activated), override: Boolean(r.override), note: (r.override_note as string) ?? null, updatedBy: (r.updated_by as string) ?? null, updatedAt: r.updated_at ? new Date(String(r.updated_at)) : null }]));
}
export async function setGate(partner: string, g: Gate, actor: string): Promise<void> {
  const p = await db();
  await p.query(`INSERT INTO ${S()}.ad_hub_gates (partner, live, has_transactions, audience_activated, override, override_note, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT (partner) DO UPDATE SET live = EXCLUDED.live, has_transactions = EXCLUDED.has_transactions, audience_activated = EXCLUDED.audience_activated, override = EXCLUDED.override, override_note = EXCLUDED.override_note, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [partner, g.live, g.hasTransactions, g.audienceActivated, g.override, g.note, actor]);
  await audit(actor, "gate.set", partner, `live=${g.live} transactions=${g.hasTransactions} audience=${g.audienceActivated} override=${g.override}${g.note ? ` note=${g.note}` : ""}`);
}
export async function purgeTestGate(partner: string): Promise<void> {
  const p = await db();
  await p.query(`DELETE FROM ${S()}.ad_hub_gates WHERE partner = $1`, [partner]);
}
export async function payoutSettings(): Promise<PayoutSettings> {
  const p = await db();
  const { rows } = await p.query(`SELECT key, value FROM ${S()}.ad_settings WHERE key IN ('payout_cadence','payout_net_days')`);
  const m = new Map(rows.map((r) => [String(r.key), String(r.value)]));
  return { cadence: m.get("payout_cadence") === "quarterly" ? "quarterly" : "monthly", netDays: Math.max(0, Math.min(120, Number(m.get("payout_net_days") ?? 30) || 0)) };
}
export async function setPayoutSettings(v: PayoutSettings, actor: string): Promise<void> {
  const p = await db();
  for (const [k, val] of [["payout_cadence", v.cadence], ["payout_net_days", String(v.netDays)]] as const)
    await p.query(`INSERT INTO ${S()}.ad_settings (key, value, updated_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`, [k, val, actor]);
  await audit(actor, "payout.timing", `${v.cadence}`, `Net ${v.netDays}`);
}

/**
 * Statements per payee and month from collected, delivered ad revenue (charged ledger lines). Promo-credit delivery is free credit, not
 * collected revenue, so it earns no royalty or override. Each line uses the rate and recipients in effect at its own time.
 */
export async function statements(months = 6, opts: { testOnly?: boolean } = {}): Promise<{ lines: RoyaltyRow[]; summary: MonthSummary[] }> {
  const p = await db();
  const since = new Date();
  since.setUTCDate(1);
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCMonth(since.getUTCMonth() - (months - 1));
  const [{ rows }, rates, recips, approved, g, ps] = await Promise.all([
    p.query(
      `SELECT l.partner, l.campaign_id::text AS cid, l.at, l.currency, (-l.amount_micros)::bigint AS gross, coalesce(l.channel, 'brokerage') AS channel
         FROM ${S()}.ad_ledger l JOIN ${S()}.ad_campaigns c ON c.id = l.campaign_id
        WHERE l.kind = 'charge' AND l.is_test = ${opts.testOnly ? "true" : "false"} AND l.partner IS NOT NULL AND l.at >= $1 AND coalesce(c.order_kind, '') NOT LIKE 'promo %'`,
      [since.toISOString()],
    ),
    p.query(`SELECT * FROM ${S()}.ad_rate_history`),
    p.query(`SELECT * FROM ${S()}.ad_override_recipients`),
    p.query(`SELECT * FROM ${S()}.ad_payouts`),
    gates(),
    payoutSettings(),
  ]);
  const chRates = await channelRateHistory();
  const lines: ChargeLine[] = rows.map((r) => ({ partner: String(r.partner), campaignId: String(r.cid), at: new Date(String(r.at)), currency: String(r.currency), grossMicros: num(r.gross), source: "ad", channel: (["brokerage", "scale_direct", "internal"].includes(String(r.channel)) ? r.channel : "brokerage") as Channel }));
  const split = splitCharges(lines, rates.rows.map(toRate), recips.rows.map(toRecipient), chRates);
  // Referral commissions (sale-time, per referred paid order) join the same statements, so approve / batch / mark paid work unchanged.
  const refs = splitReferralOrders((await listReferralOrders({ since, testOnly: opts.testOnly })).map(toLine), rates.rows.map(toRate), recips.rows.map(toRecipient), chRates);
  split.payees.push(...refs.payees);
  const appr = new Map(approved.rows.map((r) => [`${r.partner}|${r.month}|${r.currency}`, r]));
  const out: RoyaltyRow[] = split.payees.map((a) => {
    // Frozen payouts overlay test and real rows alike (test hubs have their own payee keys), so QA shows the real approved/batched/paid status.
    const fz = appr.get(`${a.key}|${a.month}|${a.currency}`);
    const bps = a.bpsSeen.size === 1 ? [...a.bpsSeen][0]! : a.bpsSeen.size ? Math.max(...a.bpsSeen) : null;
    const open = !fz;
    // Referral lines are on collected sales, not hub delivery, so the hub payout gate does not apply to them.
    const held = open && !a.pending && a.source !== "referral" && !gatePassed(g.get(a.partner));
    return {
      partner: a.key, kind: a.kind, label: a.label, hub: a.partner, source: a.source, month: a.month, currency: a.currency,
      grossMicros: fz ? num(fz.gross_micros) : a.basis, units: a.units, shareBps: fz ? num(fz.share_bps) : a.pending ? null : bps,
      payableMicros: fz ? num(fz.payable_micros) : a.pending ? null : a.payable,
      status: fz ? (fz.status === "paid" ? "paid" : "approved") : held ? "held" : "calculated", heldReason: held ? "held: not activated" : null,
      dueAt: dueDate(a.month, ps.cadence, ps.netDays), approvedBy: fz ? String(fz.approved_by) : null, approvedAt: fz ? new Date(String(fz.approved_at)) : null,
      overrideNote: overrideLabel(a.overrides) || null, isTest: Boolean(opts.testOnly), batchId: fz ? ((fz.batch_id as string) ?? null) : null, paidRef: fz ? ((fz.paid_ref as string) ?? null) : null, paidAt: fz?.paid_at ? new Date(String(fz.paid_at)) : null, paidBy: fz ? ((fz.paid_by as string) ?? null) : null, payoutRef: a.payoutRef,
    };
  });
  out.sort((x, y) => (x.month === y.month ? (x.kind === y.kind ? x.label.localeCompare(y.label) : x.kind === "hub" ? -1 : 1) : x.month < y.month ? 1 : -1));
  const summary = split.months.map((m) => {
    const hub = Math.floor(m.hub), rec = Math.floor(m.recipients);
    return { month: m.month, currency: m.currency, grossMicros: Math.round(m.gross), overrideMicros: Math.floor(m.override), recipientsMicros: rec, hubMicros: hub, retainedMicros: Math.round(m.gross - m.pendingGross) - Math.floor(m.override) - hub, pendingMicros: Math.round(m.pendingGross), byChannel: m.byChannel };
  });
  return { lines: out, summary };
}

export async function royalties(months = 6, opts: { testOnly?: boolean } = {}): Promise<RoyaltyRow[]> {
  return (await statements(months, opts)).lines;
}

/** Legacy: per-hub royalty % (now a dated per-hub rate row; override % inherits the global default). */
export async function partnerShares(): Promise<Map<string, number | null>> {
  const now = Date.now();
  const rates = (await rateHistory());
  const parts = new Set(AD_SLOTS.filter((s) => s.partner).map((s) => s.partner));
  return new Map([...parts].map((p) => [p, ratesAt(rates, p, now)?.hubBps ?? null]));
}
export async function setPartnerShare(partner: string, bps: number | null, actor: string): Promise<void> {
  await addRate({ partner, overrideBps: null, hubBps: bps, tiers: null, effectiveAt: new Date() }, actor);
}

/** Approve a statement line: freezes basis, rate and payable. Held or pending lines can't be approved. Records only; no money moves. */
export async function approvePayout(partner: string, month: string, currency: string, actor: string): Promise<RoyaltyRow | null> {
  const pick = (rows: RoyaltyRow[]) => rows.find((x) => x.partner === partner && x.month === month && x.currency === currency);
  // Real lines first; test hubs (QA) fall back to the test statements so the full flow can be proven in production.
  const r = pick(await royalties(13)) ?? pick(await royalties(13, { testOnly: true }));
  if (!r || r.shareBps === null || r.payableMicros === null || r.status !== "calculated") return null;
  const p = await db();
  await p.query(
    `INSERT INTO ${S()}.ad_payouts (partner, month, currency, gross_micros, share_bps, payable_micros, approved_by, kind, label, payee_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
    [partner, month, currency, r.grossMicros, r.shareBps, r.payableMicros, actor, r.kind, r.label, r.payoutRef ?? null],
  );
  await audit(actor, "payout.approve", `${partner}|${month}|${currency}`, String(r.payableMicros));
  return { ...r, status: "approved", approvedBy: actor, approvedAt: new Date() };
}

/* --------------------------------------------------------------------------------------------- alerts */
export async function getAlertPrefs(email: string): Promise<{ categories: string[]; optedIn: boolean }> {
  const p = await db();
  const { rows } = await p.query(`SELECT categories, opted_in FROM ${S()}.ad_alert_prefs WHERE email = $1`, [email.toLowerCase()]);
  return rows[0] ? { categories: arr(rows[0].categories), optedIn: Boolean(rows[0].opted_in) } : { categories: [], optedIn: false };
}
export async function setAlertPrefs(email: string, categories: string[], optedIn: boolean): Promise<void> {
  const p = await db();
  await p.query(
    `INSERT INTO ${S()}.ad_alert_prefs (email, categories, opted_in) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET categories = EXCLUDED.categories, opted_in = EXCLUDED.opted_in, updated_at = now()`,
    [email.toLowerCase(), categories, optedIn],
  );
}
export async function alertSubscribers(): Promise<Array<{ email: string; categories: string[] }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT email, categories FROM ${S()}.ad_alert_prefs WHERE opted_in = true`);
  return rows.map((r) => ({ email: String(r.email), categories: arr(r.categories) }));
}

/** One new-hub alert per hub per email: true the first time only. */
export async function claimHubAlert(hubKey: string, email: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`INSERT INTO ${S()}.ad_hub_alerts_sent (hub_key, email) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING hub_key`, [hubKey, email.toLowerCase()]);
  return rows.length > 0;
}
export async function alertsOff(email: string): Promise<void> {
  const p = await db();
  await p.query(`UPDATE ${S()}.ad_alert_prefs SET opted_in = false, updated_at = now() WHERE email = $1`, [email.toLowerCase()]);
  await audit(email.toLowerCase(), "alerts.unsubscribe", email.toLowerCase());
}

export async function auditLog(limit = 100): Promise<Array<{ at: Date; actor: string | null; action: string; target: string | null; detail: string | null }>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_audit ORDER BY at DESC LIMIT $1`, [limit]);
  return rows.map((r) => ({ at: new Date(String(r.at)), actor: (r.actor as string) ?? null, action: String(r.action), target: (r.target as string) ?? null, detail: (r.detail as string) ?? null }));
}

/** Remove one test campaign and everything it produced. Refuses anything not flagged is_test. */
export async function purgeTestCampaign(id: string, actor: string): Promise<boolean> {
  const c = await getCampaign(id);
  if (!c || !c.isTest) return false;
  const p = await db();
  await p.query(`DELETE FROM ${S()}.ad_qr_links WHERE campaign_id = $1 AND is_test = true`, [id]);
  await p.query(`DELETE FROM ${S()}.ad_events WHERE campaign_id = $1 AND is_test = true`, [id]);
  await p.query(`DELETE FROM ${S()}.ad_ledger WHERE campaign_id = $1 AND is_test = true`, [id]);
  await p.query(`DELETE FROM ${S()}.ad_creative_variants WHERE creative_id IN (SELECT id FROM ${S()}.ad_creatives WHERE campaign_id = $1)`, [id]);
  await p.query(`DELETE FROM ${S()}.ad_creatives WHERE campaign_id = $1`, [id]);
  await p.query(`DELETE FROM ${S()}.ad_campaigns WHERE id = $1 AND is_test = true`, [id]);
  await audit(actor, "campaign.purge_test", id, c.brand);
  return true;
}

/* --------------------------------------------------------------------------------------------- permanent print QR links */
export const QR_LINK_KINDS = ["reader", "sponsor", "house", "survey", "founding25", "tablecard"] as const;
export type QrLinkKind = (typeof QR_LINK_KINDS)[number];

export type QrLink = {
  code: string;
  campaignId: string | null;
  slotKey: string | null;
  creativeId: string | null;
  destinationUrl: string;
  utmCampaign: string;
  kind: QrLinkKind;
  locationLabel: string | null;
  active: boolean;
  isTest: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const toQrLink = (r: Record<string, unknown>): QrLink => ({
  code: String(r.code),
  campaignId: r.campaign_id ? String(r.campaign_id) : null,
  slotKey: (r.slot_key as string) ?? null,
  creativeId: r.creative_id ? String(r.creative_id) : null,
  destinationUrl: String(r.destination_url),
  utmCampaign: String(r.utm_campaign),
  kind: (QR_LINK_KINDS as readonly string[]).includes(String(r.kind)) ? (String(r.kind) as QrLinkKind) : "reader",
  locationLabel: (r.location_label as string) ?? null,
  active: Boolean(r.active),
  isTest: Boolean(r.is_test),
  createdAt: new Date(String(r.created_at)),
  updatedAt: new Date(String(r.updated_at)),
});

export type NewQrLink = {
  code: string;
  campaignId?: string | null;
  slotKey?: string | null;
  creativeId?: string | null;
  destinationUrl: string;
  utmCampaign: string;
  kind: QrLinkKind;
  locationLabel?: string | null;
  active?: boolean;
  isTest?: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Upsert a permanent print QR link. Changing a destination is a row update, never a reprint. */
export async function upsertQrLink(input: NewQrLink, actor: string): Promise<QrLink> {
  const code = input.code.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(code)) throw new Error("Invalid QR code slug.");
  if (!(QR_LINK_KINDS as readonly string[]).includes(input.kind)) throw new Error("Invalid QR link kind.");
  const campaignId = input.campaignId && UUID_RE.test(input.campaignId) ? input.campaignId : null;
  const creativeId = input.creativeId && UUID_RE.test(input.creativeId) ? input.creativeId : null;
  const p = await db();
  const { rows } = await p.query(
    `INSERT INTO ${S()}.ad_qr_links (code, campaign_id, slot_key, creative_id, destination_url, utm_campaign, kind, location_label, active, is_test)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (code) DO UPDATE SET
       campaign_id = EXCLUDED.campaign_id, slot_key = EXCLUDED.slot_key, creative_id = EXCLUDED.creative_id,
       destination_url = EXCLUDED.destination_url, utm_campaign = EXCLUDED.utm_campaign, kind = EXCLUDED.kind,
       location_label = EXCLUDED.location_label, active = EXCLUDED.active, is_test = EXCLUDED.is_test, updated_at = now()
     RETURNING *`,
    [code, campaignId, input.slotKey ?? null, creativeId, input.destinationUrl.trim(), input.utmCampaign.trim(), input.kind, input.locationLabel ?? null, input.active !== false, input.isTest === true],
  );
  // Any campaign attached to a print QR gets the 30-day publication attribution window.
  if (campaignId) {
    await p.query(
      `UPDATE ${S()}.ad_campaigns SET click_window_days = $2, updated_at = now() WHERE id = $1 AND click_window_days < $2`,
      [campaignId, PUBLICATION_CLICK_WINDOW_DAYS],
    );
  }
  await audit(actor, "qr.upsert", code, `${input.kind} → ${input.destinationUrl.slice(0, 200)}`);
  return toQrLink(rows[0]!);
}

export async function getQrLink(code: string): Promise<QrLink | null> {
  const clean = code.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(clean)) return null;
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_qr_links WHERE code = $1`, [clean]);
  return rows[0] ? toQrLink(rows[0]) : null;
}

export async function listQrLinks(opts: { campaignId?: string; campaignIds?: string[]; activeOnly?: boolean; kind?: QrLinkKind; includeTest?: boolean } = {}): Promise<QrLink[]> {
  const p = await db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.campaignId) {
    params.push(opts.campaignId);
    where.push(`campaign_id = $${params.length}::uuid`);
  }
  if (opts.campaignIds) {
    if (opts.campaignIds.length === 0) return [];
    params.push(opts.campaignIds);
    where.push(`campaign_id = ANY($${params.length}::uuid[])`);
  }
  if (opts.activeOnly) where.push("active = true");
  if (opts.includeTest === false) where.push("is_test = false");
  if (opts.kind) {
    params.push(opts.kind);
    where.push(`kind = $${params.length}`);
  }
  const { rows } = await p.query(
    `SELECT * FROM ${S()}.ad_qr_links ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 500`,
    params,
  );
  return rows.map(toQrLink);
}

export async function setQrLinkActive(code: string, active: boolean, actor: string): Promise<boolean> {
  const clean = code.trim().toLowerCase();
  const p = await db();
  const { rows } = await p.query(`UPDATE ${S()}.ad_qr_links SET active = $2, updated_at = now() WHERE code = $1 RETURNING code`, [clean, active]);
  if (rows.length) await audit(actor, active ? "qr.enable" : "qr.disable", clean);
  return rows.length > 0;
}

export type QrCodeStats = { scans: number; requests: number; convs: number; convValueMicros: number };

/** Aggregate scan, attributed request, and conversion counts per permanent QR code. */
export async function qrStatsByCode(opts: { codes?: string[]; campaignIds?: string[]; includeTest?: boolean; sinceDays?: number } = {}): Promise<Map<string, QrCodeStats>> {
  const out = new Map<string, QrCodeStats>();
  if (opts.codes && opts.codes.length === 0) return out;
  if (opts.campaignIds && opts.campaignIds.length === 0) return out;
  const p = await db();
  const since = new Date(Date.now() - (opts.sinceDays ?? 400) * 864e5).toISOString();
  const where = [`at >= $1`, `qr_code IS NOT NULL`, `kind IN ('qr_scan', 'qr_request', 'conv')`];
  const params: unknown[] = [since];
  if (opts.codes) {
    params.push(opts.codes);
    where.push(`qr_code = ANY($${params.length}::text[])`);
  }
  if (opts.campaignIds) {
    params.push(opts.campaignIds);
    where.push(`campaign_id = ANY($${params.length}::uuid[])`);
  }
  if (opts.includeTest === false) where.push("is_test = false");
  const { rows } = await p.query(
    `SELECT qr_code, kind, count(*)::int AS n, COALESCE(sum(value_micros),0)::bigint AS v
       FROM ${S()}.ad_events WHERE ${where.join(" AND ")} GROUP BY qr_code, kind`,
    params,
  );
  for (const r of rows) {
    const code = String(r.qr_code);
    const s = out.get(code) ?? { scans: 0, requests: 0, convs: 0, convValueMicros: 0 };
    const n = num(r.n);
    if (r.kind === "qr_scan") s.scans += n;
    else if (r.kind === "qr_request") s.requests += n;
    else if (r.kind === "conv") {
      s.convs += n;
      s.convValueMicros += num(r.v);
    }
    out.set(code, s);
  }
  return out;
}

/** Look up an optional campaign_id associated with an active QR link for a given publication slot. */
export async function findCampaignIdForSlot(slotKey: string): Promise<string | null> {
  const p = await db();
  const { rows } = await p.query(
    `SELECT campaign_id FROM ${S()}.ad_qr_links
     WHERE slot_key = $1 AND active = true AND campaign_id IS NOT NULL
     ORDER BY updated_at DESC LIMIT 1`,
    [slotKey],
  );
  return rows[0]?.campaign_id ? String(rows[0].campaign_id) : null;
}

export const SLOT_KEYS = AD_SLOTS.map((s) => s.key);

/* --------------------------------------------------------------------------------------------- hub inventory on contract */
let invAt = 0;
const INV_MS = 15_000;
async function refreshInventory(p: Queryable, force = false): Promise<void> {
  if (!force && Date.now() - invAt < INV_MS) return;
  invAt = Date.now();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_hubs ORDER BY created_at`);
  setContractHubs(rows.map(toHub));
}
const toHub = (r: Record<string, unknown>): ContractHub & { createdBy: string | null; createdAt: Date } => ({
  key: String(r.key), name: String(r.name), category: String(r.category ?? ""), url: String(r.url), partner: String(r.partner), contractRef: String(r.contract_ref),
  status: r.status === "paused" ? "paused" : "live", isTest: Boolean(r.is_test), createdBy: (r.created_by as string) ?? null, createdAt: new Date(String(r.created_at)),
});

export async function listContractHubs(): Promise<Array<ReturnType<typeof toHub>>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_hubs ORDER BY created_at DESC`);
  return rows.map(toHub);
}

/** Onboard (or update) a hub on contract: its placements become sellable at card rates. A contract reference is required. */
export async function upsertContractHub(h: ContractHub, actor: string): Promise<void> {
  const p = await db();
  await p.query(
    `INSERT INTO ${S()}.ad_hubs (key, name, category, url, partner, contract_ref, status, is_test, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (key) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, url = EXCLUDED.url, partner = EXCLUDED.partner, contract_ref = EXCLUDED.contract_ref, status = EXCLUDED.status, updated_at = now()`,
    [h.key, h.name, h.category, h.url, h.partner, h.contractRef, h.status, h.isTest, actor],
  );
  await refreshInventory(p, true);
  await audit(actor, "hub.onboard", h.key, `${h.name} contract=${h.contractRef} status=${h.status}${h.isTest ? " TEST" : ""}`);
}

export async function setHubStatus(key: string, status: "live" | "paused", actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`UPDATE ${S()}.ad_hubs SET status = $2, updated_at = now() WHERE key = $1 RETURNING key`, [key, status]);
  await refreshInventory(p, true);
  await audit(actor, `hub.${status}`, key);
  return rows.length > 0;
}

/** Remove a QA hub. Refuses real hubs. Test ledger lines on it go with their test campaigns (purgeTestCampaign). */
export async function purgeTestHub(key: string, actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(`DELETE FROM ${S()}.ad_hubs WHERE key = $1 AND is_test = true RETURNING key, partner`, [key]);
  if (rows[0]) {
    const partner = String(rows[0].partner);
    await p.query(`DELETE FROM ${S()}.ad_hub_gates WHERE partner = $1`, [partner]);
    await p.query(`DELETE FROM ${S()}.ad_rate_history WHERE partner = $1`, [partner]);
    await p.query(`DELETE FROM ${S()}.ad_payouts WHERE partner = $1 OR partner LIKE $2`, [partner, `rcpt:%@${partner}`]);
  }
  await refreshInventory(p, true);
  if (rows.length) await audit(actor, "hub.purge_test", key);
  return rows.length > 0;
}

/* --------------------------------------------------------------------------------------------- manual payouts */
/** Record that an approved statement was paid outside this system (e-transfer, cheque, wire). Records only; no money moves. */
export async function markPayoutPaid(partner: string, month: string, currency: string, ref: string, actor: string): Promise<boolean> {
  const p = await db();
  const { rows } = await p.query(
    `UPDATE ${S()}.ad_payouts SET status = 'paid', paid_ref = $4, paid_by = $5, paid_at = now() WHERE partner = $1 AND month = $2 AND currency = $3 AND status = 'approved' RETURNING partner`,
    [partner, month, currency, ref, actor],
  );
  if (rows.length) await audit(actor, "payout.mark_paid", `${partner}|${month}|${currency}`, ref);
  return rows.length > 0;
}

export async function payoutRows(): Promise<Array<Record<string, unknown>>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_payouts ORDER BY month DESC, partner`);
  return rows;
}

/** Payout batch: every approved, unpaid line gets one batch id (records only). Returns the rows for the Stripe-ready CSV. */
export async function createPayoutBatch(actor: string, payees?: string[]): Promise<{ batchId: string; rows: Array<Record<string, unknown>> }> {
  const p = await db();
  const batchId = `batch_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const only = payees?.length ? payees : null;
  // The real Pay batch (no payees named) never picks up QA test-hub lines; a QA batch names its payees.
  const testHubs = only ? [] : (await listContractHubs()).filter((h) => h.isTest).map((h) => h.partner);
  const { rows } = await p.query(
    `UPDATE ${S()}.ad_payouts SET batch_id = $1 WHERE status = 'approved' AND batch_id IS NULL AND ($2::text[] IS NULL OR partner = ANY($2))
       AND NOT (regexp_replace(regexp_replace(partner, '^rcpt:[^@]*@', ''), '#transaction$', '') = ANY($3::text[])) RETURNING *`,
    [batchId, only, testHubs],
  );
  if (rows.length) await audit(actor, "payout.batch", batchId, `${rows.length} lines`);
  return { batchId, rows };
}
export async function batchRows(batchId: string): Promise<Array<Record<string, unknown>>> {
  const p = await db();
  const { rows } = await p.query(`SELECT * FROM ${S()}.ad_payouts WHERE batch_id = $1 ORDER BY partner`, [batchId]);
  return rows;
}
export async function purgeTestPayouts(prefix: string): Promise<void> {
  const p = await db();
  await p.query(`DELETE FROM ${S()}.ad_payouts WHERE partner LIKE $1`, [`${prefix}%`]);
}

/* --------------------------------------------------------------------------------------------- edition reader subscribers */
export type EditionSubscriber = {
  id: number;
  pubSlug: string;
  issue: string;
  firstName: string;
  email: string;
  postalCode: string;
  fsa: string;
  consentAt: Date;
  sourceQr: string | null;
  brClick: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  isTest: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type EditionLiveSummary = {
  pubSlug: string;
  issue: string;
  subscribers: {
    total: number;
    issueTotal: number;
    byFsa: Array<{ fsa: string; count: number }>;
  };
  qr: {
    activeCodes: number;
    totalScans: number;
  };
  updatedAt: string;
};

function toEditionSubscriber(r: Record<string, unknown>): EditionSubscriber {
  return {
    id: num(r.id),
    pubSlug: String(r.pub_slug),
    issue: String(r.issue),
    firstName: String(r.first_name),
    email: String(r.email),
    postalCode: String(r.postal_code),
    fsa: String(r.fsa),
    consentAt: new Date(String(r.consent_at)),
    sourceQr: (r.source_qr as string) ?? null,
    brClick: (r.br_click as string) ?? null,
    utmSource: (r.utm_source as string) ?? null,
    utmMedium: (r.utm_medium as string) ?? null,
    utmCampaign: (r.utm_campaign as string) ?? null,
    isTest: Boolean(r.is_test),
    createdAt: new Date(String(r.created_at)),
    updatedAt: new Date(String(r.updated_at)),
  };
}

export async function upsertEditionSubscriber(input: {
  pubSlug: string;
  issue: string;
  firstName: string;
  email: string;
  postalCode: string;
  fsa: string;
  consentAt?: Date;
  sourceQr?: string | null;
  brClick?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  isTest?: boolean;
}): Promise<EditionSubscriber> {
  const p = await db();
  const consentAt = input.consentAt ?? new Date();
  const email = input.email.trim().toLowerCase();
  const { rows } = await p.query(
    `INSERT INTO ${S()}.edition_subscribers
      (pub_slug, issue, first_name, email, postal_code, fsa, consent_at, source_qr, br_click, utm_source, utm_medium, utm_campaign, is_test)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (pub_slug, email) DO UPDATE SET
       issue = EXCLUDED.issue,
       first_name = EXCLUDED.first_name,
       postal_code = EXCLUDED.postal_code,
       fsa = EXCLUDED.fsa,
       consent_at = EXCLUDED.consent_at,
       source_qr = COALESCE(${S()}.edition_subscribers.source_qr, EXCLUDED.source_qr),
       br_click = COALESCE(${S()}.edition_subscribers.br_click, EXCLUDED.br_click),
       utm_source = COALESCE(${S()}.edition_subscribers.utm_source, EXCLUDED.utm_source),
       utm_medium = COALESCE(${S()}.edition_subscribers.utm_medium, EXCLUDED.utm_medium),
       utm_campaign = COALESCE(${S()}.edition_subscribers.utm_campaign, EXCLUDED.utm_campaign),
       is_test = ${S()}.edition_subscribers.is_test OR EXCLUDED.is_test,
       updated_at = now()
     RETURNING *`,
    [
      input.pubSlug,
      input.issue,
      input.firstName,
      email,
      input.postalCode,
      input.fsa,
      consentAt,
      input.sourceQr ?? null,
      input.brClick ?? null,
      input.utmSource ?? null,
      input.utmMedium ?? null,
      input.utmCampaign ?? null,
      Boolean(input.isTest),
    ],
  );
  return toEditionSubscriber(rows[0]!);
}

export async function listEditionSubscribers(opts: { pubSlug?: string; includeTest?: boolean; limit?: number } = {}): Promise<EditionSubscriber[]> {
  const p = await db();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.pubSlug) {
    params.push(opts.pubSlug);
    where.push(`pub_slug = $${params.length}`);
  }
  if (!opts.includeTest) {
    where.push(`is_test = false`);
  }
  params.push(Math.max(1, Math.min(500, opts.limit ?? 200)));
  const { rows } = await p.query(
    `SELECT * FROM ${S()}.edition_subscribers ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT $${params.length}`,
    params,
  );
  return rows.map(toEditionSubscriber);
}

/** Real Postgres-backed aggregate counts for an edition (zero PII, zero fabricated counts). */
export async function getEditionLiveSummary(pubSlug: string, issue: string): Promise<EditionLiveSummary> {
  const p = await db();
  const qrPrefix = `lp-${pubSlug}-${issue}-%`;
  const slotPrefix = `pub-${pubSlug}-${issue}.%`;
  const [subTotals, fsaRows, qrLinks, qrScans] = await Promise.all([
    p.query(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE issue = $2)::int AS issue_total
       FROM ${S()}.edition_subscribers WHERE pub_slug = $1 AND is_test = false`,
      [pubSlug, issue],
    ),
    p.query(
      `SELECT fsa, count(*)::int AS n FROM ${S()}.edition_subscribers
       WHERE pub_slug = $1 AND is_test = false
       GROUP BY fsa ORDER BY n DESC, fsa ASC LIMIT 24`,
      [pubSlug],
    ),
    p.query(
      `SELECT count(*)::int AS n FROM ${S()}.ad_qr_links
       WHERE active = true AND is_test = false AND (code LIKE $1 OR slot_key LIKE $2)`,
      [qrPrefix, slotPrefix],
    ),
    p.query(
      `SELECT count(*)::int AS n FROM ${S()}.ad_events
       WHERE kind = 'qr_scan' AND is_test = false AND (qr_code LIKE $1 OR slot_key LIKE $2)`,
      [qrPrefix, slotPrefix],
    ),
  ]);
  return {
    pubSlug,
    issue,
    subscribers: {
      total: num(subTotals.rows[0]?.total),
      issueTotal: num(subTotals.rows[0]?.issue_total),
      byFsa: fsaRows.rows.map((r) => ({ fsa: String(r.fsa), count: num(r.n) })),
    },
    qr: {
      activeCodes: num(qrLinks.rows[0]?.n),
      totalScans: num(qrScans.rows[0]?.n),
    },
    updatedAt: new Date().toISOString(),
  };
}

export interface EditionReaderNote {
  id: number;
  pubSlug: string;
  issue: string;
  kind: string;
  topic: string | null;
  choice: string | null;
  message: string | null;
  postalPrefix: string | null;
  isTest: boolean;
}

export async function recordEditionReaderNote(input: {
  pubSlug: string;
  issue: string;
  kind: "blind_table_vote" | "nomination" | "after_nine";
  topic?: string | null;
  choice?: string | null;
  message?: string | null;
  postalPrefix?: string | null;
  isTest?: boolean;
}): Promise<EditionReaderNote> {
  const p = await db();
  const { rows } = await p.query(
    `INSERT INTO ${S()}.edition_reader_notes
      (pub_slug, issue, kind, topic, choice, message, postal_prefix, is_test)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id, pub_slug, issue, kind, topic, choice, message, postal_prefix, is_test`,
    [
      input.pubSlug,
      input.issue,
      input.kind,
      input.topic ?? null,
      input.choice ?? null,
      input.message ?? null,
      input.postalPrefix ?? null,
      Boolean(input.isTest),
    ],
  );
  const row = rows[0]!;
  return {
    id: num(row.id),
    pubSlug: String(row.pub_slug),
    issue: String(row.issue),
    kind: String(row.kind),
    topic: row.topic == null ? null : String(row.topic),
    choice: row.choice == null ? null : String(row.choice),
    message: row.message == null ? null : String(row.message),
    postalPrefix: row.postal_prefix == null ? null : String(row.postal_prefix),
    isTest: Boolean(row.is_test),
  };
}

export type EditionAnalyticsEventName =
  | "page_view"
  | "survey_start"
  | "chapter_view"
  | "question_skip"
  | "survey_submit"
  | "survey_unlock"
  | "share_click"
  | "expert_link_click"
  | "sponsor_click";

export interface EditionAnalyticsWontSay {
  minResponses: number;
  sampleCount: number;
  withheld: boolean;
  questions: Array<{ questionId: string; chapter: number; skipCount: number; skipRate: number }>;
}

export interface EditionAnalyticsSummary {
  totalEvents: number;
  byEvent: Record<string, number>;
  byDay: Array<{ day: string; eventName: string; count: number }>;
  byPage: Array<{ pageSlug: string; count: number }>;
  byChapter: Array<{ chapter: number; count: number }>;
  byExpertLink: Array<{ targetKey: string; count: number }>;
  bySponsorLink: Array<{ targetKey: string; count: number }>;
  byRefSource: Array<{ refSource: string; count: number }>;
  wontSay: EditionAnalyticsWontSay;
}

export async function recordEditionAnalyticsEvent(input: {
  pubSlug: string;
  issue: string;
  eventName: EditionAnalyticsEventName;
  pageSlug?: string | null;
  chapter?: number | null;
  questionId?: string | null;
  targetKey?: string | null;
  refSource?: string | null;
  isTest?: boolean;
}): Promise<void> {
  const p = await db();
  await p.query(
    `INSERT INTO ${S()}.edition_analytics_events
      (pub_slug, issue, event_name, page_slug, chapter, question_id, target_key, ref_source, is_test)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      input.pubSlug,
      input.issue,
      input.eventName,
      input.pageSlug ?? null,
      input.chapter ?? null,
      input.questionId ?? null,
      input.targetKey ?? null,
      input.refSource ?? null,
      Boolean(input.isTest),
    ],
  );
}

const EDITION_ANALYTICS_MIN_SKIP_SAMPLE = 10;

export async function getEditionAnalyticsSummary(
  pubSlug: string,
  issue: string,
  opts: { days?: number; includeTest?: boolean } = {},
): Promise<EditionAnalyticsSummary> {
  const p = await db();
  const days = Math.max(1, Math.min(365, Math.floor(opts.days ?? 30)));
  const testClause = opts.includeTest ? "" : "AND is_test = false";
  const baseWhere = `WHERE pub_slug = $1 AND issue = $2 AND created_day >= CURRENT_DATE - ($3::int - 1) ${testClause}`;
  const params = [pubSlug, issue, days];

  const [byEventRes, byDayRes, byPageRes, byChapterRes, byExpertRes, bySponsorRes, byRefRes, bySkipRes] = await Promise.all([
    p.query(
      `SELECT event_name, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere}
       GROUP BY event_name
       ORDER BY n DESC, event_name ASC`,
      params,
    ),
    p.query(
      `SELECT to_char(created_day, 'YYYY-MM-DD') AS day, event_name, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere}
       GROUP BY created_day, event_name
       ORDER BY created_day ASC, event_name ASC`,
      params,
    ),
    p.query(
      `SELECT page_slug, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND event_name = 'page_view' AND page_slug IS NOT NULL
       GROUP BY page_slug
       ORDER BY n DESC, page_slug ASC
       LIMIT 50`,
      params,
    ),
    p.query(
      `SELECT chapter, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND event_name = 'chapter_view' AND chapter IS NOT NULL
       GROUP BY chapter
       ORDER BY chapter ASC`,
      params,
    ),
    p.query(
      `SELECT target_key, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND event_name = 'expert_link_click' AND target_key IS NOT NULL
       GROUP BY target_key
       ORDER BY n DESC, target_key ASC
       LIMIT 50`,
      params,
    ),
    p.query(
      `SELECT target_key, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND event_name = 'sponsor_click' AND target_key IS NOT NULL
       GROUP BY target_key
       ORDER BY n DESC, target_key ASC
       LIMIT 50`,
      params,
    ),
    p.query(
      `SELECT ref_source, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND ref_source IS NOT NULL
       GROUP BY ref_source
       ORDER BY n DESC, ref_source ASC
       LIMIT 50`,
      params,
    ),
    p.query(
      `SELECT question_id, chapter, count(*)::int AS n
       FROM ${S()}.edition_analytics_events
       ${baseWhere} AND event_name = 'question_skip' AND question_id IS NOT NULL AND chapter IS NOT NULL
       GROUP BY question_id, chapter
       ORDER BY n DESC, question_id ASC
       LIMIT 50`,
      params,
    ),
  ]);

  const byEvent: Record<string, number> = {};
  let totalEvents = 0;
  for (const r of byEventRes.rows) {
    const k = String(r.event_name);
    const c = num(r.n);
    byEvent[k] = c;
    totalEvents += c;
  }

  const byChapter = byChapterRes.rows.map((r) => ({ chapter: num(r.chapter), count: num(r.n) }));
  const chapterCountMap = new Map<number, number>(byChapter.map((c) => [c.chapter, c.count]));
  const maxChapterViews = byChapter.reduce((m, c) => Math.max(m, c.count), 0);
  const sampleCount = Math.max(byEvent.survey_start ?? 0, byEvent.survey_submit ?? 0, maxChapterViews);

  let wontSay: EditionAnalyticsWontSay;
  if (sampleCount < EDITION_ANALYTICS_MIN_SKIP_SAMPLE) {
    wontSay = {
      minResponses: EDITION_ANALYTICS_MIN_SKIP_SAMPLE,
      sampleCount,
      withheld: true,
      questions: [],
    };
  } else {
    const questions: EditionAnalyticsWontSay["questions"] = [];
    for (const r of bySkipRes.rows) {
      const ch = num(r.chapter);
      const skipCount = num(r.n);
      const denom = Math.max(chapterCountMap.get(ch) ?? 0, byEvent.survey_submit ?? 0, byEvent.survey_start ?? 0);
      if (denom < EDITION_ANALYTICS_MIN_SKIP_SAMPLE) continue;
      questions.push({
        questionId: String(r.question_id),
        chapter: ch,
        skipCount,
        skipRate: Math.min(100, Math.round((skipCount / denom) * 100)),
      });
    }
    questions.sort((a, b) =>
      b.skipRate - a.skipRate ||
      b.skipCount - a.skipCount ||
      b.chapter - a.chapter ||
      a.questionId.localeCompare(b.questionId),
    );
    wontSay = {
      minResponses: EDITION_ANALYTICS_MIN_SKIP_SAMPLE,
      sampleCount,
      withheld: false,
      questions,
    };
  }

  return {
    totalEvents,
    byEvent,
    byDay: byDayRes.rows.map((r) => ({ day: String(r.day), eventName: String(r.event_name), count: num(r.n) })),
    byPage: byPageRes.rows.map((r) => ({ pageSlug: String(r.page_slug), count: num(r.n) })),
    byChapter,
    byExpertLink: byExpertRes.rows.map((r) => ({ targetKey: String(r.target_key), count: num(r.n) })),
    bySponsorLink: bySponsorRes.rows.map((r) => ({ targetKey: String(r.target_key), count: num(r.n) })),
    byRefSource: byRefRes.rows.map((r) => ({ refSource: String(r.ref_source), count: num(r.n) })),
    wontSay,
  };
}

export interface EditionAggregateSummary {
  pubSlug: string;
  issue: string;
  subscribersTotal: number;
  subscribersIssueTotal: number;
  surveyResponsesTotal: number;
  surveyUnlocksTotal: number;
  analyticsEvents30d: number;
  pageViews30d: number;
  surveyStarts30d: number;
  surveySubmits30d: number;
  sponsorClicks30d: number;
  expertLinkClicks30d: number;
  shareClicks30d: number;
  digitalAdViews30d: number;
  digitalAdClicks30d: number;
  qrScans30d: number;
  qrScansTotal: number;
}

/** Zero-PII aggregate summaries across all active editions (for Friday CRM sync). Never returns names, emails, IPs, or write-ins. */
export async function listEditionAggregateSummaries(
  opts: { includeTest?: boolean; days?: number } = {},
): Promise<EditionAggregateSummary[]> {
  const p = await db();
  const days = Math.max(1, Math.min(365, Math.floor(opts.days ?? 30)));
  const sinceIso = new Date(Date.now() - days * 864e5).toISOString();
  const testClause = opts.includeTest ? "" : "AND is_test = false";
  const testWhere = opts.includeTest ? "" : "WHERE is_test = false";

  const [edSub, edAna, edSurv, edQr] = await Promise.all([
    p.query(`SELECT DISTINCT pub_slug, issue FROM ${S()}.edition_subscribers ${testWhere}`),
    p.query(`SELECT DISTINCT pub_slug, issue FROM ${S()}.edition_analytics_events ${testWhere}`),
    p.query(`SELECT DISTINCT survey_id FROM ${S()}.edition_survey_responses ${testWhere}`),
    p.query(
      `SELECT DISTINCT slot_key FROM ${S()}.ad_qr_links
       WHERE slot_key LIKE 'pub-%' ${testClause}`,
    ),
  ]);

  const editionKeys = new Map<string, { pubSlug: string; issue: string }>();
  const addKey = (pubSlug: string, issue: string) => {
    const slug = pubSlug.trim().toLowerCase();
    const iss = issue.trim().toLowerCase();
    if (!slug || !iss) return;
    editionKeys.set(`${slug}/${iss}`, { pubSlug: slug, issue: iss });
  };
  for (const r of edSub.rows) addKey(String(r.pub_slug), String(r.issue));
  for (const r of edAna.rows) addKey(String(r.pub_slug), String(r.issue));
  for (const r of edSurv.rows) {
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z0-9]{1,12})$/.exec(String(r.survey_id));
    if (m) addKey(m[1]!, m[2]!);
  }
  for (const r of edQr.rows) {
    const m = /^pub-([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z0-9]{1,12})\./.exec(String(r.slot_key));
    if (m) addKey(m[1]!, m[2]!);
  }

  const out: EditionAggregateSummary[] = [];
  for (const { pubSlug, issue } of [...editionKeys.values()].sort((a, b) =>
    a.pubSlug.localeCompare(b.pubSlug) || a.issue.localeCompare(b.issue),
  )) {
    const surveyId = `${pubSlug}-${issue}`;
    const slotPrefix = `pub-${pubSlug}-${issue}.%`;
    const qrPrefix = `lp-${pubSlug}-${issue}-%`;
    const [subRes, survRes, unlockRes, anaRes, adRes, qrRes] = await Promise.all([
      p.query(
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE issue = $2)::int AS issue_total
         FROM ${S()}.edition_subscribers WHERE pub_slug = $1 ${testClause}`,
        [pubSlug, issue],
      ),
      p.query(
        `SELECT count(*)::int AS n FROM ${S()}.edition_survey_responses WHERE survey_id = $1 ${testClause}`,
        [surveyId],
      ),
      p.query(
        `SELECT count(*)::int AS n FROM ${S()}.edition_survey_unlocks WHERE survey_id = $1 ${testClause}`,
        [surveyId],
      ),
      p.query(
        `SELECT event_name, count(*)::int AS n
         FROM ${S()}.edition_analytics_events
         WHERE pub_slug = $1 AND issue = $2 AND created_day >= CURRENT_DATE - ($3::int - 1) ${testClause}
         GROUP BY event_name`,
        [pubSlug, issue, days],
      ),
      p.query(
        `SELECT kind, count(*)::int AS n
         FROM ${S()}.ad_events
         WHERE slot_key LIKE $1 AND kind IN ('view', 'click') AND at >= $2 ${testClause}
         GROUP BY kind`,
        [slotPrefix, sinceIso],
      ),
      p.query(
        `SELECT
           count(*)::int AS total,
           count(*) FILTER (WHERE at >= $3)::int AS recent
         FROM ${S()}.ad_events
         WHERE kind = 'qr_scan' AND (slot_key LIKE $1 OR qr_code LIKE $2) ${testClause}`,
        [slotPrefix, qrPrefix, sinceIso],
      ),
    ]);

    const ev = new Map<string, number>();
    let analyticsEvents30d = 0;
    for (const r of anaRes.rows) {
      const n = num(r.n);
      ev.set(String(r.event_name), n);
      analyticsEvents30d += n;
    }
    const ads = new Map<string, number>();
    for (const r of adRes.rows) ads.set(String(r.kind), num(r.n));

    out.push({
      pubSlug,
      issue,
      subscribersTotal: num(subRes.rows[0]?.total),
      subscribersIssueTotal: num(subRes.rows[0]?.issue_total),
      surveyResponsesTotal: num(survRes.rows[0]?.n),
      surveyUnlocksTotal: num(unlockRes.rows[0]?.n),
      analyticsEvents30d,
      pageViews30d: ev.get("page_view") ?? 0,
      surveyStarts30d: ev.get("survey_start") ?? 0,
      surveySubmits30d: ev.get("survey_submit") ?? 0,
      sponsorClicks30d: ev.get("sponsor_click") ?? 0,
      expertLinkClicks30d: ev.get("expert_link_click") ?? 0,
      shareClicks30d: ev.get("share_click") ?? 0,
      digitalAdViews30d: ads.get("view") ?? 0,
      digitalAdClicks30d: ads.get("click") ?? 0,
      qrScans30d: num(qrRes.rows[0]?.recent),
      qrScansTotal: num(qrRes.rows[0]?.total),
    });
  }
  return out;
}

