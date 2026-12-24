-- Permanent print QR redirects + per-code event attribution (additive only).
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts DDL (runs in public for prod and ads_preview for preview).

CREATE TABLE IF NOT EXISTS ad_qr_links (
  code text PRIMARY KEY,
  campaign_id uuid,
  slot_key text,
  creative_id uuid,
  destination_url text NOT NULL,
  utm_campaign text NOT NULL,
  kind text NOT NULL,
  location_label text,
  active boolean NOT NULL DEFAULT true,
  is_test boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ad_qr_links_campaign ON ad_qr_links (campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ad_qr_links_kind ON ad_qr_links (kind);

ALTER TABLE IF EXISTS ad_events ADD COLUMN IF NOT EXISTS qr_code text;
CREATE INDEX IF NOT EXISTS ad_events_qr_code ON ad_events (qr_code) WHERE qr_code IS NOT NULL;
