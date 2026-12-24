-- Anonymous Rosedale Survey storage (additive only).
-- Strictly separated tables: edition_survey_responses holds anonymous answers only
-- (no email, no IP, no exact timestamp, no foreign key to unlocks or subscribers);
-- edition_survey_unlocks holds reader unlock details and hashed bearer tokens.
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts DDL (runs in public for prod and ads_preview for preview).

CREATE TABLE IF NOT EXISTS edition_survey_responses (
  id bigserial PRIMARY KEY,
  survey_id text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  submission_id text NOT NULL UNIQUE,
  postal_prefix text NOT NULL,
  profile text NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  write_ins jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_test boolean NOT NULL DEFAULT false,
  created_day date NOT NULL DEFAULT CURRENT_DATE
);

CREATE INDEX IF NOT EXISTS edition_survey_responses_survey_live
  ON edition_survey_responses (survey_id)
  WHERE is_test = false;

CREATE TABLE IF NOT EXISTS edition_survey_unlocks (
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
  UNIQUE (survey_id, email)
);

CREATE INDEX IF NOT EXISTS edition_survey_unlocks_token
  ON edition_survey_unlocks (survey_id, results_token_hash);
