-- Edition reader subscribers (additive only).
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts DDL (runs in public for prod and ads_preview for preview).

CREATE TABLE IF NOT EXISTS edition_subscribers (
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
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS edition_subscribers_pub_email ON edition_subscribers (pub_slug, email);
CREATE INDEX IF NOT EXISTS edition_subscribers_pub_issue ON edition_subscribers (pub_slug, issue);
CREATE INDEX IF NOT EXISTS edition_subscribers_pub_fsa ON edition_subscribers (pub_slug, fsa);
