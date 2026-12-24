/**
 * Anonymous Postgres-backed Edition Survey logic (validation, isolated persistence, and thresholded aggregation).
 *
 * Privacy separation rules:
 * - edition_survey_responses stores ONLY survey_id, version, submission_id, postal_prefix, profile,
 *   answers, write_ins, is_test, and created_day (DATE only). Never stores IP, email, name, or exact timestamp.
 * - edition_survey_unlocks is completely separate with zero join or foreign key to edition_survey_responses.
 * - GET /results never returns write-ins, raw rows, or breakdowns below minimum thresholds
 *   (n < 10 for all; n < 25 on either side of M4W/M4T or woman/man pairs).
 */
import { createHash, randomBytes } from "node:crypto";
import { adSchema, rawAdPool } from "./adserver/store";
import { normalizeCanadianPostalCode } from "./editions";

export const SURVEY_MIN_QUESTION_RESPONSES = 10;
export const SURVEY_MIN_SEGMENT_SIDE = 25;

export type SurveyPostalPrefix = "M4W" | "M4T" | "Other";
export type SurveyProfile = "woman" | "man" | "undisclosed";

export type SurveySpec = {
  surveyId: string;
  choiceOptions: Record<string, readonly string[]>;
  writeInLimits: Record<string, number>;
};

export const ROSEDALE_01_CHOICE_OPTIONS: Record<string, readonly string[]> = {
  q1: ["under_25k", "25k_75k", "75k_200k", "200k_plus", "no_comment"],
  q2: ["yes_zero_regrets", "yes_check_comps", "almost", "never"],
  q3: ["trainer_pilates", "wine", "chef_housekeeping", "skin_beauty", "camps_tutors"],
  q4: ["before_6", "6_7", "7_8", "after_8", "dog"],
  q5: ["almost_never", "1_2", "3_4", "most", "pass"],
  q6: ["contractor_convoys", "yonge_hazards", "basement_dig", "leaf_blowers"],
  q7: ["west_of_avenue", "ossington_dundas", "yorkville_corner", "home"],
  q8: ["under_25", "25_45", "45_80", "80_plus", "zero_proof"],
  q10: ["sauna_plunge", "pilates_strength", "longevity_labs", "sleep", "wine_walk"],
  q11: ["oura", "whoop", "watch", "nothing"],
  q12: ["under_6", "6_7", "7_8", "8_plus", "kids"],
  q13: ["almost_nightly", "weekly", "weekends_away", "rarely"],
  q14: ["second_glass", "scrolling", "better_things", "work_email"],
  q15: ["separate_bedrooms", "edible", "hotel_night", "still_obsessed"],
  q16: ["muskoka_georgian", "collingwood_blue", "pec_niagara", "south", "europe_ski"],
  q17: ["in_home_massage", "tailor_organizer", "direct_flights", "spa_north"],
  q18: ["eyeing", "five_years", "lock_leave", "never"],
};

export const ROSEDALE_01_WRITE_IN_LIMITS: Record<string, number> = {
  q9: 160,
  confession: 240,
};

const SURVEY_SPECS: Record<string, SurveySpec> = {
  "rosedale-01": {
    surveyId: "rosedale-01",
    choiceOptions: ROSEDALE_01_CHOICE_OPTIONS,
    writeInLimits: ROSEDALE_01_WRITE_IN_LIMITS,
  },
};

export function getSurveySpec(surveyId: string): SurveySpec | null {
  return SURVEY_SPECS[surveyId] ?? null;
}

const POSTAL_PREFIXES = new Set<string>(["M4W", "M4T", "Other"]);
const PROFILES = new Set<string>(["woman", "man", "undisclosed"]);
const SUBMISSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function sanitizeWriteIn(raw: string, maxLen: number): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export type ValidatedSurveySubmit = {
  surveyId: string;
  version: number;
  submissionId: string;
  postalPrefix: SurveyPostalPrefix;
  profile: SurveyProfile;
  answers: Record<string, string>;
  writeIns: Record<string, string>;
};

export function validateSurveySubmit(
  expectedSurveyId: string,
  body: unknown,
): { ok: true; data: ValidatedSurveySubmit } | { ok: false; error: string } {
  const spec = getSurveySpec(expectedSurveyId);
  if (!spec) return { ok: false, error: "Survey not found." };
  if (!isPlainObject(body)) return { ok: false, error: "Invalid request payload." };

  const surveyId = typeof body.surveyId === "string" ? body.surveyId.trim() : "";
  if (surveyId !== expectedSurveyId) return { ok: false, error: "Invalid surveyId." };

  let version = 1;
  if (body.version !== undefined) {
    if (typeof body.version !== "number" || !Number.isInteger(body.version) || body.version < 1 || body.version > 100) {
      return { ok: false, error: "Invalid survey version." };
    }
    version = body.version;
  }

  const submissionId = typeof body.submissionId === "string" ? body.submissionId.trim() : "";
  if (!SUBMISSION_ID_RE.test(submissionId)) {
    return { ok: false, error: "Invalid submissionId." };
  }

  const postalPrefix = typeof body.postalPrefix === "string" ? body.postalPrefix.trim() : "";
  if (!POSTAL_PREFIXES.has(postalPrefix)) {
    return { ok: false, error: "Invalid postalPrefix." };
  }

  const profile = typeof body.profile === "string" ? body.profile.trim() : "";
  if (!PROFILES.has(profile)) {
    return { ok: false, error: "Invalid profile." };
  }

  if (body.answers !== undefined && !isPlainObject(body.answers)) {
    return { ok: false, error: "Invalid answers." };
  }
  const rawAnswers = isPlainObject(body.answers) ? body.answers : {};
  const cleanAnswers: Record<string, string> = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const allowed = spec.choiceOptions[qId];
    if (!allowed) return { ok: false, error: `Unknown question: ${qId}` };
    if (typeof val !== "string" || !allowed.includes(val)) {
      return { ok: false, error: `Invalid option for ${qId}.` };
    }
    cleanAnswers[qId] = val;
  }

  if (body.writeIns !== undefined && !isPlainObject(body.writeIns)) {
    return { ok: false, error: "Invalid writeIns." };
  }
  const rawWriteIns = isPlainObject(body.writeIns) ? body.writeIns : {};
  const cleanWriteIns: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawWriteIns)) {
    const maxLen = spec.writeInLimits[key];
    if (!maxLen) return { ok: false, error: `Unknown write-in field: ${key}` };
    if (typeof val !== "string") return { ok: false, error: `Invalid write-in value for ${key}.` };
    const cleaned = sanitizeWriteIn(val, maxLen);
    if (cleaned) cleanWriteIns[key] = cleaned;
  }

  if (Object.keys(cleanAnswers).length === 0 && Object.keys(cleanWriteIns).length === 0) {
    return { ok: false, error: "At least one answer is required." };
  }

  return {
    ok: true,
    data: {
      surveyId,
      version,
      submissionId,
      postalPrefix: postalPrefix as SurveyPostalPrefix,
      profile: profile as SurveyProfile,
      answers: cleanAnswers,
      writeIns: cleanWriteIns,
    },
  };
}

export type ValidatedSurveyUnlock = {
  surveyId: string;
  firstName: string;
  lastName: string | null;
  email: string;
  postalCode: string;
  fsa: string;
  optIn: boolean;
};

export function validateSurveyUnlock(
  expectedSurveyId: string,
  body: unknown,
): { ok: true; data: ValidatedSurveyUnlock } | { ok: false; error: string } {
  const spec = getSurveySpec(expectedSurveyId);
  if (!spec) return { ok: false, error: "Survey not found." };
  if (!isPlainObject(body)) return { ok: false, error: "Invalid request payload." };

  const surveyId = typeof body.surveyId === "string" ? body.surveyId.trim() : "";
  if (surveyId !== expectedSurveyId) return { ok: false, error: "Invalid surveyId." };

  const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 80) : "";
  if (!firstName) return { ok: false, error: "Enter your first name." };

  const rawLastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 80) : "";
  const lastName = rawLastName || null;

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase().slice(0, 254) : "";
  if (!EMAIL_RE.test(email)) return { ok: false, error: "Enter a valid email address." };

  const normalizedPostal = normalizeCanadianPostalCode(body.postalCode);
  if (!normalizedPostal) {
    return { ok: false, error: "Enter a valid Canadian postal code (for example, M4W 1A1)." };
  }

  const optIn = body.optIn === true;

  return {
    ok: true,
    data: {
      surveyId,
      firstName,
      lastName,
      email,
      postalCode: normalizedPostal.postalCode,
      fsa: normalizedPostal.fsa,
      optIn,
    },
  };
}

export function hashResultsToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateResultsToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isSurveyStorageUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; cause?: unknown };
  const code = typeof e.code === "string" ? e.code : "";
  if (
    code === "42P01" ||
    code === "3F000" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "ETIMEDOUT" ||
    code === "57P01" ||
    code === "57P03" ||
    code === "08001" ||
    code === "08006"
  ) {
    return true;
  }
  const msg = typeof e.message === "string" ? e.message : "";
  if (
    /does not exist/i.test(msg) ||
    /DATABASE_URL/i.test(msg) ||
    /ECONNREFUSED|connection terminated|connect E/i.test(msg)
  ) {
    return true;
  }
  return e.cause ? isSurveyStorageUnavailableError(e.cause) : false;
}

export async function insertSurveyResponse(input: ValidatedSurveySubmit & { isTest: boolean }): Promise<void> {
  const p = await rawAdPool();
  const s = adSchema();
  await p.query(
    `INSERT INTO ${s}.edition_survey_responses
      (survey_id, version, submission_id, postal_prefix, profile, answers, write_ins, is_test)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
     ON CONFLICT (submission_id) DO NOTHING`,
    [
      input.surveyId,
      input.version,
      input.submissionId,
      input.postalPrefix,
      input.profile,
      JSON.stringify(input.answers),
      JSON.stringify(input.writeIns),
      Boolean(input.isTest),
    ],
  );
}

export async function upsertSurveyUnlock(
  input: ValidatedSurveyUnlock & { pubSlug: string; issue: string; isTest: boolean },
): Promise<{ resultsToken: string }> {
  const p = await rawAdPool();
  const s = adSchema();
  const resultsToken = generateResultsToken();
  const tokenHash = hashResultsToken(resultsToken);
  const consentAt = input.optIn ? new Date() : null;

  await p.query(
    `INSERT INTO ${s}.edition_survey_unlocks
      (survey_id, first_name, last_name, email, postal_code, fsa, opt_in, consent_at, results_token_hash, is_test)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (survey_id, email) DO UPDATE SET
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       postal_code = EXCLUDED.postal_code,
       fsa = EXCLUDED.fsa,
       opt_in = ${s}.edition_survey_unlocks.opt_in OR EXCLUDED.opt_in,
       consent_at = CASE
         WHEN EXCLUDED.opt_in THEN COALESCE(${s}.edition_survey_unlocks.consent_at, EXCLUDED.consent_at)
         ELSE ${s}.edition_survey_unlocks.consent_at
       END,
       results_token_hash = EXCLUDED.results_token_hash,
       is_test = ${s}.edition_survey_unlocks.is_test OR EXCLUDED.is_test,
       updated_at = now()`,
    [
      input.surveyId,
      input.firstName,
      input.lastName,
      input.email,
      input.postalCode,
      input.fsa,
      input.optIn,
      consentAt,
      tokenHash,
      Boolean(input.isTest),
    ],
  );

  // Best-effort subscriber sync ONLY when explicit CASL opt-in is checked.
  // Never touches edition_survey_responses and never sends email.
  if (input.optIn && consentAt) {
    try {
      await p.query(
        `INSERT INTO ${s}.edition_subscribers
          (pub_slug, issue, first_name, email, postal_code, fsa, consent_at, is_test)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (pub_slug, email) DO UPDATE SET
           issue = EXCLUDED.issue,
           first_name = EXCLUDED.first_name,
           postal_code = EXCLUDED.postal_code,
           fsa = EXCLUDED.fsa,
           consent_at = EXCLUDED.consent_at,
           is_test = ${s}.edition_subscribers.is_test OR EXCLUDED.is_test,
           updated_at = now()`,
        [
          input.pubSlug,
          input.issue,
          input.firstName,
          input.email,
          input.postalCode,
          input.fsa,
          consentAt,
          Boolean(input.isTest),
        ],
      );
    } catch {
      // Do not fail survey unlock if edition_subscribers is not present yet.
    }
  }

  return { resultsToken };
}

export async function hasValidResultsToken(surveyId: string, rawToken: string): Promise<boolean> {
  const token = rawToken.trim();
  if (!token || token.length < 16 || token.length > 256) return false;
  const p = await rawAdPool();
  const s = adSchema();
  const tokenHash = hashResultsToken(token);
  const { rows } = await p.query(
    `SELECT 1 FROM ${s}.edition_survey_unlocks WHERE survey_id = $1 AND results_token_hash = $2 LIMIT 1`,
    [surveyId, tokenHash],
  );
  return rows.length > 0;
}

export type SurveyAllBreakdown =
  | { n: number; withheld: true }
  | { n: number; options: Record<string, number> };

export type SurveySegmentBreakdown =
  | { withheld: true }
  | { n: number; options: Record<string, number> };

export type SurveyQuestionResult = {
  all: SurveyAllBreakdown;
  segments: {
    M4W: SurveySegmentBreakdown;
    M4T: SurveySegmentBreakdown;
    woman: SurveySegmentBreakdown;
    man: SurveySegmentBreakdown;
  };
};

export type SurveyResultsPayload = {
  questions: Record<string, SurveyQuestionResult>;
};

type CounterBucket = {
  n: number;
  options: Record<string, number>;
};

function makeBucket(optionIds: readonly string[]): CounterBucket {
  const options: Record<string, number> = {};
  for (const id of optionIds) options[id] = 0;
  return { n: 0, options };
}

export function aggregateSurveyRows(
  spec: SurveySpec,
  rows: ReadonlyArray<{ postal_prefix?: unknown; profile?: unknown; answers?: unknown }>,
): SurveyResultsPayload {
  const buckets: Record<
    string,
    {
      all: CounterBucket;
      M4W: CounterBucket;
      M4T: CounterBucket;
      woman: CounterBucket;
      man: CounterBucket;
    }
  > = {};

  for (const [qId, optIds] of Object.entries(spec.choiceOptions)) {
    buckets[qId] = {
      all: makeBucket(optIds),
      M4W: makeBucket(optIds),
      M4T: makeBucket(optIds),
      woman: makeBucket(optIds),
      man: makeBucket(optIds),
    };
  }

  for (const row of rows) {
    const prefix = typeof row.postal_prefix === "string" ? row.postal_prefix : "";
    const profile = typeof row.profile === "string" ? row.profile : "";
    let parsedAnswers: unknown = row.answers;
    if (typeof parsedAnswers === "string") {
      try {
        parsedAnswers = JSON.parse(parsedAnswers);
      } catch {
        continue;
      }
    }
    if (!isPlainObject(parsedAnswers)) continue;

    for (const [qId, optVal] of Object.entries(parsedAnswers)) {
      if (typeof optVal !== "string") continue;
      const b = buckets[qId];
      if (!b || !(optVal in b.all.options)) continue;

      b.all.n += 1;
      b.all.options[optVal] += 1;

      if (prefix === "M4W") {
        b.M4W.n += 1;
        b.M4W.options[optVal] += 1;
      } else if (prefix === "M4T") {
        b.M4T.n += 1;
        b.M4T.options[optVal] += 1;
      }

      if (profile === "woman") {
        b.woman.n += 1;
        b.woman.options[optVal] += 1;
      } else if (profile === "man") {
        b.man.n += 1;
        b.man.options[optVal] += 1;
      }
    }
  }

  const questions: Record<string, SurveyQuestionResult> = {};
  for (const [qId, b] of Object.entries(buckets)) {
    const all: SurveyAllBreakdown =
      b.all.n < SURVEY_MIN_QUESTION_RESPONSES
        ? { n: b.all.n, withheld: true }
        : { n: b.all.n, options: b.all.options };

    const postalReady = b.M4W.n >= SURVEY_MIN_SEGMENT_SIDE && b.M4T.n >= SURVEY_MIN_SEGMENT_SIDE;
    const genderReady = b.woman.n >= SURVEY_MIN_SEGMENT_SIDE && b.man.n >= SURVEY_MIN_SEGMENT_SIDE;

    questions[qId] = {
      all,
      segments: {
        M4W: postalReady ? { n: b.M4W.n, options: b.M4W.options } : { withheld: true },
        M4T: postalReady ? { n: b.M4T.n, options: b.M4T.options } : { withheld: true },
        woman: genderReady ? { n: b.woman.n, options: b.woman.options } : { withheld: true },
        man: genderReady ? { n: b.man.n, options: b.man.options } : { withheld: true },
      },
    };
  }

  return { questions };
}

export async function getSurveyResults(surveyId: string): Promise<SurveyResultsPayload | null> {
  const spec = getSurveySpec(surveyId);
  if (!spec) return null;
  const p = await rawAdPool();
  const s = adSchema();
  const { rows } = await p.query(
    `SELECT postal_prefix, profile, answers
     FROM ${s}.edition_survey_responses
     WHERE survey_id = $1 AND is_test = false`,
    [surveyId],
  );
  return aggregateSurveyRows(spec, rows);
}
