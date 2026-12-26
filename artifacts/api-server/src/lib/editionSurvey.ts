/**
 * Anonymous Postgres-backed Edition Survey logic (validation, isolated persistence, and thresholded aggregation).
 *
 * Privacy separation rules:
 * - edition_survey_responses stores ONLY survey_id, version, submission_id, postal_prefix, profile,
 *   answers, write_ins, is_test, and created_day (DATE only). Never stores IP, email, name, or exact timestamp.
 * - edition_survey_unlocks is completely separate with zero join or foreign key to edition_survey_responses.
 * - GET /results never returns write-ins (including q22), raw rows, or breakdowns below minimum thresholds:
 *   n < 10 for all; n < 25 on either side of M4W/M4T, woman/man, or under45/45plus pairs;
 *   plus a leftover-group subtraction guard withholding any split pair when 1 <= all.n - (sideA.n + sideB.n) <= 9.
 */
import { createHash, randomBytes } from "node:crypto";
import { adSchema, rawAdPool } from "./adserver/store";
import { normalizeCanadianPostalCode } from "./editions";

export const SURVEY_MIN_QUESTION_RESPONSES = 10;
export const SURVEY_MIN_SEGMENT_SIDE = 25;

export type SurveyPostalPrefix = "M4W" | "M4T" | "Other";
export type SurveyProfile = "woman" | "man" | "undisclosed";

export type SurveyQuestionSpec =
  | { kind: "single"; options: readonly string[] }
  | { kind: "multi"; options: readonly string[]; maxSelect: number };

export type SurveyVersionSpec = {
  surveyId: string;
  version: number;
  questions: Record<string, SurveyQuestionSpec>;
  writeInLimits: Record<string, number>;
};

const single = (options: readonly string[]): SurveyQuestionSpec => ({ kind: "single", options });
const multi = (options: readonly string[], maxSelect: number): SurveyQuestionSpec => ({
  kind: "multi",
  options,
  maxSelect,
});

export const ROSEDALE_01_V1_QUESTIONS: Record<string, SurveyQuestionSpec> = {
  q1: single(["under_25k", "25k_75k", "75k_200k", "200k_plus", "no_comment"]),
  q2: single(["yes_zero_regrets", "yes_check_comps", "almost", "never"]),
  q3: single(["trainer_pilates", "wine", "chef_housekeeping", "skin_beauty", "camps_tutors"]),
  q4: single(["before_6", "6_7", "7_8", "after_8", "dog"]),
  q5: single(["almost_never", "1_2", "3_4", "most", "pass"]),
  q6: single(["contractor_convoys", "yonge_hazards", "basement_dig", "leaf_blowers"]),
  q7: single(["west_of_avenue", "ossington_dundas", "yorkville_corner", "home"]),
  q8: single(["under_25", "25_45", "45_80", "80_plus", "zero_proof"]),
  q10: single(["sauna_plunge", "pilates_strength", "longevity_labs", "sleep", "wine_walk"]),
  q11: single(["oura", "whoop", "watch", "nothing"]),
  q12: single(["under_6", "6_7", "7_8", "8_plus", "kids"]),
  q13: single(["almost_nightly", "weekly", "weekends_away", "rarely"]),
  q14: single(["second_glass", "scrolling", "better_things", "work_email"]),
  q15: single(["separate_bedrooms", "edible", "hotel_night", "still_obsessed"]),
  q16: single(["muskoka_georgian", "collingwood_blue", "pec_niagara", "south", "europe_ski"]),
  q17: single(["in_home_massage", "tailor_organizer", "direct_flights", "spa_north"]),
  q18: single(["eyeing", "five_years", "lock_leave", "never"]),
};

export const ROSEDALE_01_V1_WRITE_IN_LIMITS: Record<string, number> = {
  q9: 160,
  confession: 240,
};

export const ROSEDALE_01_V2_QUESTIONS: Record<string, SurveyQuestionSpec> = {
  q1: single(["under_25", "25_34", "35_44", "45_54", "55_64", "65_plus"]),
  q2: single(["single", "living_apart", "partnered_no_kids", "partnered_kids", "starting_fresh"]),
  q3: single(["under_2", "2_5", "6_15", "15_plus", "born_raised"]),
  q4: single(["under_25k", "25k_75k", "75k_200k", "200k_plus", "no_comment"]),
  q5: single(["yes_no_regrets", "yes_check_comps", "almost", "no_timed_well"]),
  q6: single(["trainer_pilates", "wine_cellar", "chef_housekeeping", "longevity_labs", "cars_club_dues"]),
  q7: single(["0_1", "2_3", "4_5", "6_7"]),
  q8: multi(["strength", "pilates_yoga", "run_cycle_ravine", "racquets_golf_ski", "dog_walks"], 2),
  q9: single(["sauna_plunge", "physio_osteo", "supplements_labs", "sleep_optimization", "none_vibing"]),
  q10: single(["oura", "apple_watch", "whoop_garmin", "none"]),
  q11: multi(
    [
      "hosting_dinners",
      "wine_restaurants",
      "ski_muskoka",
      "art_design_theatre",
      "golf_tennis_pickleball",
      "live_music_late",
      "investing_founders",
      "wellness_travel",
    ],
    3,
  ),
  q12: single(["muskoka_bay", "blue_tremblant", "pec", "staying_put", "pearson_billy"]),
  q13: single(["under_25", "25_45", "45_90", "90_plus", "na_af"]),
  q14: single(["0_1", "2_3", "4_5", "every_night"]),
  q15: single(["suv_line", "leaf_blowers", "year_three_reno", "unleashed_doodle", "no_ravine_wave"]),
  q16: single(["eyeing_one", "empty_nest", "never_ravine", "proper_terrace"]),
  q17: single(["under_monthly", "1_2_month", "weekly", "2_3_week", "4_plus_week", "prefer_not"]),
  q18: single(["exhaustion_phones", "house_logistics", "invisible_work", "same_routine", "alcohol_screens", "all_good"]),
  q19: single(["mostly_me", "mostly_partner", "pretty_even", "who_remembers"]),
  q20: single(["slow_down", "plan_night_away", "verbal_desire", "try_something_new", "mental_load"]),
  q21: single(["already_thriving", "seriously_tempted", "never", "snoring_only"]),
  q23: single([
    "auto_theft_crime",
    "growth_immigration",
    "taxes_services",
    "traffic_transit",
    "schools_family",
    "leaving_five_years",
  ]),
  q24: single(["M4W", "M4T", "Other"]),
  q25: single(["woman", "man", "undisclosed"]),
};

export const ROSEDALE_01_V2_WRITE_IN_LIMITS: Record<string, number> = {
  q22: 280,
};

export const SURVEY_V2_QUESTION_CHAPTERS: Readonly<Record<string, number>> = Object.freeze({
  q4: 1,
  q5: 1,
  q7: 2,
  q8: 2,
  q13: 3,
  q16: 3,
  q23: 3,
  q17: 4,
  q18: 4,
  q19: 4,
  q20: 4,
  q21: 4,
  q22: 5,
  q24: 6,
  q25: 6,
  q1: 6,
});

type SurveyRegistryEntry = {
  currentVersion: number;
  versions: Record<number, SurveyVersionSpec>;
};

const SURVEY_REGISTRY: Record<string, SurveyRegistryEntry> = {
  "rosedale-01": {
    currentVersion: 2,
    versions: {
      1: {
        surveyId: "rosedale-01",
        version: 1,
        questions: ROSEDALE_01_V1_QUESTIONS,
        writeInLimits: ROSEDALE_01_V1_WRITE_IN_LIMITS,
      },
      2: {
        surveyId: "rosedale-01",
        version: 2,
        questions: ROSEDALE_01_V2_QUESTIONS,
        writeInLimits: ROSEDALE_01_V2_WRITE_IN_LIMITS,
      },
    },
  },
};

export function getSurveySpec(surveyId: string, version?: number): SurveyVersionSpec | null {
  const entry = SURVEY_REGISTRY[surveyId];
  if (!entry) return null;
  const targetVersion = version ?? entry.currentVersion;
  return entry.versions[targetVersion] ?? null;
}

const POSTAL_PREFIXES = new Set<string>(["M4W", "M4T", "Other"]);
const PROFILES = new Set<string>(["woman", "man", "undisclosed"]);
const UNDER45_AGE_OPTIONS = new Set<string>(["under_25", "25_34", "35_44"]);
const PLUS45_AGE_OPTIONS = new Set<string>(["45_54", "55_64", "65_plus"]);
const SUBMISSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function sanitizeWriteIn(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type ValidatedSurveySubmit = {
  surveyId: string;
  version: number;
  submissionId: string;
  postalPrefix: SurveyPostalPrefix;
  profile: SurveyProfile;
  answers: Record<string, string | string[]>;
  writeIns: Record<string, string>;
};

export function validateSurveySubmit(
  expectedSurveyId: string,
  body: unknown,
): { ok: true; data: ValidatedSurveySubmit } | { ok: false; error: string } {
  const currentSpec = getSurveySpec(expectedSurveyId);
  if (!currentSpec) return { ok: false, error: "Survey not found." };
  if (!isPlainObject(body)) return { ok: false, error: "Invalid request payload." };

  const surveyId = typeof body.surveyId === "string" ? body.surveyId.trim() : "";
  if (surveyId !== expectedSurveyId) return { ok: false, error: "Invalid surveyId." };

  let version = currentSpec.version;
  if (body.version !== undefined) {
    if (typeof body.version !== "number" || !Number.isInteger(body.version)) {
      return { ok: false, error: "Invalid survey version." };
    }
    version = body.version;
  }
  const spec = getSurveySpec(expectedSurveyId, version);
  if (!spec) return { ok: false, error: "Invalid survey version." };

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

  if (body.answers !== undefined && body.answers !== null && !isPlainObject(body.answers)) {
    return { ok: false, error: "Invalid answers." };
  }
  const rawAnswers = isPlainObject(body.answers) ? body.answers : {};
  const cleanAnswers: Record<string, string | string[]> = {};
  for (const [qId, val] of Object.entries(rawAnswers)) {
    const qSpec = spec.questions[qId];
    if (!qSpec) return { ok: false, error: `Unknown question: ${qId}` };
    if (val === null || val === undefined || val === "") continue;

    if (qSpec.kind === "single") {
      if (typeof val !== "string" || !qSpec.options.includes(val)) {
        return { ok: false, error: `Invalid option for ${qId}.` };
      }
      cleanAnswers[qId] = val;
    } else {
      if (!Array.isArray(val)) {
        return { ok: false, error: `Invalid option list for ${qId}.` };
      }
      if (val.length === 0) continue;
      if (val.length > qSpec.maxSelect) {
        return { ok: false, error: `Too many options selected for ${qId} (max ${qSpec.maxSelect}).` };
      }
      const seen = new Set<string>();
      const cleanList: string[] = [];
      for (const item of val) {
        if (typeof item !== "string" || !qSpec.options.includes(item)) {
          return { ok: false, error: `Invalid option for ${qId}.` };
        }
        if (seen.has(item)) {
          return { ok: false, error: `Duplicate option for ${qId}.` };
        }
        seen.add(item);
        cleanList.push(item);
      }
      cleanAnswers[qId] = cleanList;
    }
  }

  if (body.writeIns !== undefined && body.writeIns !== null && !isPlainObject(body.writeIns)) {
    return { ok: false, error: "Invalid writeIns." };
  }
  const rawWriteIns = isPlainObject(body.writeIns) ? body.writeIns : {};
  const cleanWriteIns: Record<string, string> = {};
  for (const [key, val] of Object.entries(rawWriteIns)) {
    const maxLen = spec.writeInLimits[key];
    if (!maxLen) return { ok: false, error: `Unknown write-in field: ${key}` };
    if (val === null || val === undefined) continue;
    if (typeof val !== "string") return { ok: false, error: `Invalid write-in value for ${key}.` };
    const trimmedRaw = val.trim();
    if (!trimmedRaw) continue;
    if (trimmedRaw.length > maxLen) {
      return { ok: false, error: `Write-in for ${key} exceeds ${maxLen} characters.` };
    }
    const cleaned = sanitizeWriteIn(trimmedRaw);
    if (cleaned.length > maxLen) {
      return { ok: false, error: `Write-in for ${key} exceeds ${maxLen} characters.` };
    }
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
    under45: SurveySegmentBreakdown;
    "45plus": SurveySegmentBreakdown;
  };
};

export type WontSayQuestionStat = {
  questionId: string;
  chapter: number;
  skipCount: number;
  skipRate: number;
};

export type SurveyWontSayPayload =
  | {
      minResponses: number;
      sampleCount: number;
      withheld: true;
      questions: [];
    }
  | {
      minResponses: number;
      sampleCount: number;
      withheld: false;
      questions: WontSayQuestionStat[];
    };

export type SurveyResultsPayload = {
  surveyId: string;
  version: number;
  questions: Record<string, SurveyQuestionResult>;
  wontSay: SurveyWontSayPayload;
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

function bumpBucket(bucket: CounterBucket, selected: readonly string[]): void {
  bucket.n += 1;
  for (const opt of selected) bucket.options[opt] += 1;
}

/**
 * A split pair is publishable only when:
 * - overall question n >= 10
 * - both sides have n >= 25
 * - the leftover difference `all.n - (sideA.n + sideB.n)` is NOT between 1 and 9
 *   (prevents subtracting published splits from totals to infer a small leftover group).
 */
export function canPublishSplitPair(allN: number, sideAN: number, sideBN: number): boolean {
  if (allN < SURVEY_MIN_QUESTION_RESPONSES) return false;
  if (sideAN < SURVEY_MIN_SEGMENT_SIDE || sideBN < SURVEY_MIN_SEGMENT_SIDE) return false;
  const leftover = allN - (sideAN + sideBN);
  if (leftover >= 1 && leftover < SURVEY_MIN_QUESTION_RESPONSES) return false;
  return true;
}

export function aggregateSurveyRows(
  spec: SurveyVersionSpec,
  rows: ReadonlyArray<{
    postal_prefix?: unknown;
    profile?: unknown;
    answers?: unknown;
    has_q22?: unknown;
    write_ins?: unknown;
  }>,
): SurveyResultsPayload {
  const buckets: Record<
    string,
    {
      all: CounterBucket;
      M4W: CounterBucket;
      M4T: CounterBucket;
      woman: CounterBucket;
      man: CounterBucket;
      under45: CounterBucket;
      "45plus": CounterBucket;
    }
  > = {};

  for (const [qId, qSpec] of Object.entries(spec.questions)) {
    buckets[qId] = {
      all: makeBucket(qSpec.options),
      M4W: makeBucket(qSpec.options),
      M4T: makeBucket(qSpec.options),
      woman: makeBucket(qSpec.options),
      man: makeBucket(qSpec.options),
      under45: makeBucket(qSpec.options),
      "45plus": makeBucket(qSpec.options),
    };
  }

  let q22Answered = 0;

  for (const row of rows) {
    if (row.has_q22 === true) {
      q22Answered += 1;
    } else if (row.write_ins !== undefined && row.write_ins !== null) {
      let parsedWriteIns: unknown = row.write_ins;
      if (typeof parsedWriteIns === "string") {
        try {
          parsedWriteIns = JSON.parse(parsedWriteIns);
        } catch {
          parsedWriteIns = null;
        }
      }
      if (isPlainObject(parsedWriteIns) && typeof parsedWriteIns.q22 === "string" && parsedWriteIns.q22.trim().length > 0) {
        q22Answered += 1;
      }
    }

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

    const q1Val = typeof parsedAnswers.q1 === "string" ? parsedAnswers.q1 : "";
    const ageSeg = UNDER45_AGE_OPTIONS.has(q1Val)
      ? "under45"
      : PLUS45_AGE_OPTIONS.has(q1Val)
        ? "45plus"
        : "";

    for (const [qId, qSpec] of Object.entries(spec.questions)) {
      const rawVal = parsedAnswers[qId];
      if (rawVal === undefined || rawVal === null) continue;
      const b = buckets[qId]!;

      let selected: string[] = [];
      if (qSpec.kind === "single") {
        if (typeof rawVal === "string" && rawVal in b.all.options) {
          selected = [rawVal];
        }
      } else if (Array.isArray(rawVal)) {
        const seen = new Set<string>();
        for (const item of rawVal) {
          if (typeof item === "string" && item in b.all.options && !seen.has(item)) {
            seen.add(item);
            selected.push(item);
          }
        }
      }

      if (selected.length === 0) continue;

      bumpBucket(b.all, selected);

      if (prefix === "M4W") bumpBucket(b.M4W, selected);
      else if (prefix === "M4T") bumpBucket(b.M4T, selected);

      if (profile === "woman") bumpBucket(b.woman, selected);
      else if (profile === "man") bumpBucket(b.man, selected);

      if (qId !== "q1") {
        if (ageSeg === "under45") bumpBucket(b.under45, selected);
        else if (ageSeg === "45plus") bumpBucket(b["45plus"], selected);
      }
    }
  }

  const questions: Record<string, SurveyQuestionResult> = {};
  for (const [qId, b] of Object.entries(buckets)) {
    const all: SurveyAllBreakdown =
      b.all.n < SURVEY_MIN_QUESTION_RESPONSES
        ? { n: b.all.n, withheld: true }
        : { n: b.all.n, options: b.all.options };

    const postalReady = qId !== "q24" && canPublishSplitPair(b.all.n, b.M4W.n, b.M4T.n);
    const genderReady = qId !== "q25" && canPublishSplitPair(b.all.n, b.woman.n, b.man.n);
    const ageReady = qId !== "q1" && canPublishSplitPair(b.all.n, b.under45.n, b["45plus"].n);

    questions[qId] = {
      all,
      segments: {
        M4W: postalReady ? { n: b.M4W.n, options: b.M4W.options } : { withheld: true },
        M4T: postalReady ? { n: b.M4T.n, options: b.M4T.options } : { withheld: true },
        woman: genderReady ? { n: b.woman.n, options: b.woman.options } : { withheld: true },
        man: genderReady ? { n: b.man.n, options: b.man.options } : { withheld: true },
        under45: ageReady ? { n: b.under45.n, options: b.under45.options } : { withheld: true },
        "45plus": ageReady ? { n: b["45plus"].n, options: b["45plus"].options } : { withheld: true },
      },
    };
  }

  const sampleCount = rows.length;
  let wontSay: SurveyWontSayPayload;
  if (sampleCount < SURVEY_MIN_QUESTION_RESPONSES) {
    wontSay = {
      minResponses: SURVEY_MIN_QUESTION_RESPONSES,
      sampleCount,
      withheld: true,
      questions: [],
    };
  } else {
    const skipList: WontSayQuestionStat[] = [];
    for (const [qId, chapter] of Object.entries(SURVEY_V2_QUESTION_CHAPTERS)) {
      const answered = qId === "q22" ? q22Answered : (buckets[qId]?.all.n ?? 0);
      const skipCount = Math.max(0, sampleCount - answered);
      const skipRate = Math.round((skipCount / sampleCount) * 100);
      skipList.push({ questionId: qId, chapter, skipCount, skipRate });
    }
    skipList.sort((a, b) =>
      b.skipRate - a.skipRate ||
      b.skipCount - a.skipCount ||
      b.chapter - a.chapter ||
      a.questionId.localeCompare(b.questionId),
    );
    wontSay = {
      minResponses: SURVEY_MIN_QUESTION_RESPONSES,
      sampleCount,
      withheld: false,
      questions: skipList,
    };
  }

  return {
    surveyId: spec.surveyId,
    version: spec.version,
    questions,
    wontSay,
  };
}

export async function getSurveyResults(surveyId: string): Promise<SurveyResultsPayload | null> {
  const spec = getSurveySpec(surveyId);
  if (!spec) return null;
  const p = await rawAdPool();
  const s = adSchema();
  const { rows } = await p.query(
    `SELECT postal_prefix, profile, answers,
            (NULLIF(BTRIM(COALESCE(write_ins->>'q22', '')), '') IS NOT NULL) AS has_q22
     FROM ${s}.edition_survey_responses
     WHERE survey_id = $1 AND version = $2 AND is_test = false`,
    [surveyId, spec.version],
  );
  return aggregateSurveyRows(spec, rows);
}
