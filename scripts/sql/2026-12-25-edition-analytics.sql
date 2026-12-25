-- Privacy-first aggregate edition web analytics (idempotent, additive only).
-- Stores ONLY anonymous aggregate event counts (zero IP, email, name, user-agent, cookies, or survey answers).
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts DDL (runs in public for prod and ads_preview for preview).

CREATE TABLE IF NOT EXISTS edition_analytics_events (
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
  created_day date NOT NULL DEFAULT CURRENT_DATE
);

ALTER TABLE edition_analytics_events ADD COLUMN IF NOT EXISTS question_id text;

CREATE INDEX IF NOT EXISTS edition_analytics_events_pub_day
  ON edition_analytics_events (pub_slug, issue, created_day, event_name)
  WHERE is_test = false;
