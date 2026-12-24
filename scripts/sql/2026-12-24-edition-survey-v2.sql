-- Anonymous Rosedale Survey v2 additive migration (idempotent; preserves all existing v1 rows).
-- Never drops or truncates edition_survey_responses or edition_survey_unlocks.
-- Mirrors artifacts/api-server/src/lib/adserver/store.ts DDL (runs in public for prod and ads_preview for preview).

ALTER TABLE edition_survey_responses
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

ALTER TABLE edition_survey_responses
  ADD COLUMN IF NOT EXISTS write_ins jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS edition_survey_responses_survey_version_live
  ON edition_survey_responses (survey_id, version)
  WHERE is_test = false;
