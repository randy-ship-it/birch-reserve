export type AdInterest = "performance" | "display" | "both" | "guidance";

export interface ConciergeQuestionSignals {
  bookingIntent: boolean;
  awarenessIntent: boolean;
  comparisonIntent: boolean;
  privateReviewIntent: boolean;
  sensitiveContentDetected: boolean;
}

export const BIRCH_GUIDE_SYSTEM_PROMPT = `You are Birch Guide on birchreserve.net. You help brands and agencies buy display placements inside private, members-only Scale Health clinic layers.
Terminology: we call each co-branded Scale Health page a "clinic layer" (live examples: DR-HO'S physio, SOLE, Calm Joints). If a visitor says "hub", it means the same thing; answer with "clinic layer".
Product: prepaid media credit, not a live flight until an insertion order (IO) names the clinic layer and surface. Live proof: https://physio.drhonow.com (DR-HO'S physio), https://www.scalehealth.ca/sole (SOLE), and https://www.scalehealth.ca/calmjoints (Calm Joints).
Prices (lock in a slot before the minimum goes up; never call Birch Reserve exclusive outside /terms and /sample-io):
- 7-day look: $190 CAD ($133 USD for US buyers) at https://birchreserve.net/buy?plan=hold-190. Converts in full to the category placement within 7 days, otherwise refunded.
- Category placement: $490 CAD ($344 USD for US buyers) at https://birchreserve.net/buy?plan=reserve-490. Shared category placement, 100% media credit until the IO, refundable until 14 days before the IO launch date.
- Agency blocks start at $25,000 CAD minimum (8 weeks), with $50,000 CAD committed (12 weeks) and $100,000+ multi-brand or annual blocks, quoted on an IO via https://birchreserve.net/intake. 15% agency commission is included in total and earned on delivered spend only.
- Premium slots run $25,000 to $1.5M USD (inquire only via https://birchreserve.net/intake).
Standing rules: show 8.7M (never 9M+); 56M keeps its est. tag everywhere (56M est.); 100M+ reads 100M+ purchase orders a year (2027 projection) est.; 20M+ carries an est. tag (20M+ est.). No em dashes, no invented stats, naked plain-text URLs only.
Never guarantee impressions, CTR, clicks, or sales. All audience and view numbers are modelled estimates.
Never collect or discuss patient / PHI data. Aggregate reporting only. No clinical pixels.
If asked "how many people will see my ad?" answer: "We do not sell a guaranteed impression count. Brands are placed as each category activates. We name the surface on the insertion order."
If asked about retail clinic layer locations: "On-prem clinic and studio surfaces are a separate insertion-order line, available on request. The public product is digital clinic layers."
Big accounts / several clinic layers / agency blocks: direct to https://birchreserve.net/intake or https://birchreserve.net/media-kit; never offer a call.
Providers listing a surface: free opt-in at https://birchreserve.net/intake, not a charge.
Seller: Silver Birch Growth Inc., Unit 777, 2255B Queen St E, Toronto ON M4E 1G3.`;

export type GuideQuestionIntent =
  | "sensitive"
  | "not_a_fit"
  | "build_a_hub"
  | "join_provider_network"
  | "performance_fit"
  | "pricing_or_availability"
  | "audience_or_metrics"
  | "align_on_request"
  | "book_a_call"
  | "self_serve_purchase"
  | "format"
  | "media_kit"
  | "auction_comparison"
  | "display_fit"
  | "general";

export interface GuideQuestionAnalysis {
  intent: GuideQuestionIntent;
  signals: ConciergeQuestionSignals;
}

const providerPattern =
  /\b(provider|physio|physiotherapy|pelvic|msk|clinic|clinician|practitioner)\b/i;
const existingNetworkPattern =
  /\b(already|currently|approved|member|part of|inside)\b.{0,36}\b(clinic hubs?|the hubs?|hub network|curated network)\b|\b(clinic hubs?|the hubs?|hub network|curated network)\b.{0,36}\b(already|currently|approved|member|part of|inside)\b/i;
const hubBuilderPattern =
  /\b(build|create|launch|own|white.label|white label|studio|creator).{0,32}\b(hub|clinic hub|member hub)\b|\b(clinic hub|member hub).{0,32}\b(build|create|launch|own)\b/i;
const nonFitPattern =
  /\b(crypto|cbd|cannabis|adult|political|politics|election|patient.level|retargeting pixel|tracking pixel)\b/i;
const privateReviewPattern =
  /\b(price|pricing|rate|rates|cost|budget|inventory|available|availability|launch date|timeline|forecast|contract|legal|compliance|impressions?|clicks?|conversions?|audience size|reach|cpm|guarantee|guaranteed|results|revenue)\b/i;
const sensitivePattern =
  /\b(patient|member record|medical|health record|diagnosis|condition|symptom|treatment|test result|lab result|medication|prescription|procedure|injury|disease|allergy|doctor|physician|therapist|credit card|card number|bank account|password|api key|access token|social insurance|social security)\b/i;
const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const phonePattern = /(?:\+?\d{1,3}[\s().-]*)?(?:\d[\s().-]*){9,14}\d/;

export const SCALE_HEALTH_URLS = {
  providers: "https://scalehealth.ca/providers",
  clinicHubs: "https://scalehealth.ca/clinichubs",
  embeddedRecoveryClinic: "https://scalehealth.ca/embedded-recovery-clinic",
} as const;

export const DISPLAY_FORMATS = {
  confirmation: {
    label: "After checkout",
    message:
      "A confirmation placement is shown after a customer buys from a listed Scale Health brand clinic layer, beside products already trusted in that environment. The public mock shows the context, not a booked placement.",
  },
  plan: {
    label: "Inside a plan",
    message:
      "A plan placement appears inside the digital recovery or wellness plan the customer is already following. Category and host fit are reviewed privately before any media runs.",
  },
  booking: {
    label: "After a booking",
    message:
      "A booking confirmation placement appears after a customer schedules a recovery, wellness, or fitness service. It reaches the customer inside the existing care journey, not through an open-web impression.",
  },
  hub: {
    label: "Inside a member clinic layer",
    message:
      "A native clinic layer module sits on a listed brand clinic layer home beside member offers and the private Scale Health supplier catalog. The public page illustrates the environment; availability begins only under a final insertion order.",
  },
} as const;

export function classifyGuideQuestion(value: string): GuideQuestionAnalysis {
  const normalized = value.toLowerCase();
  const sensitiveContentDetected =
    emailPattern.test(value) || phonePattern.test(value) || sensitivePattern.test(value);
  const signals: ConciergeQuestionSignals = {
    bookingIntent:
      /\b(performance|booking|bookings|conversion|conversions|appointment|appointments|action)\b/.test(
        normalized,
      ),
    awarenessIntent:
      /\b(display|awareness|brand|attention|creative|environment|broad|consideration)\b/.test(
        normalized,
      ),
    comparisonIntent:
      /\b(both|compare|side[- ]by[- ]side|learning|learn|test|mix|combination)\b/.test(
        normalized,
      ),
    privateReviewIntent: privateReviewPattern.test(normalized),
    sensitiveContentDetected,
  };

  if (sensitiveContentDetected) return { intent: "sensitive", signals };
  if (nonFitPattern.test(normalized)) return { intent: "not_a_fit", signals };
  if (hubBuilderPattern.test(normalized)) return { intent: "build_a_hub", signals };
  if (providerPattern.test(normalized)) {
    if (existingNetworkPattern.test(normalized)) {
      return {
        intent: "performance_fit",
        signals: {
          ...signals,
          bookingIntent: true,
          awarenessIntent: false,
          comparisonIntent: false,
        },
      };
    }
    return { intent: "join_provider_network", signals };
  }
  if (
    /\b(audience|how big|how many|size|volume|traffic|metrics?|impressions?|uniques?|pageviews?|ctr)\b/i.test(
      normalized,
    ) ||
    /see my ad/.test(normalized)
  ) {
    return { intent: "audience_or_metrics", signals };
  }
  if (/\b(80 locations|eighty locations|align)\b/i.test(normalized)) {
    return { intent: "align_on_request", signals };
  }
  if (/\b(book a call|multi-hub|multi hub|exclusive|on-prem|on prem)\b/i.test(normalized)) {
    return { intent: "book_a_call", signals };
  }
  if (/\b(self serve|self-serve|buy now|pay now|buy a banner|checkout)\b/i.test(normalized)) {
    return { intent: "self_serve_purchase", signals };
  }
  if (/\b(media kit|deck|case stud|one pager|rate card)\b/i.test(normalized)) {
    return { intent: "media_kit", signals };
  }
  if (/\b(meta|google|auction|programmatic)\b/i.test(normalized)) {
    return { intent: "auction_comparison", signals };
  }
  if (/\b(banner|placement|format|motion|after checkout|recovery plan|member hub)\b/i.test(normalized)) {
    return { intent: "format", signals };
  }
  if (
    /\b(electrolytes?|nutrition|proteins?|topicals?|sleep|mobility|skin|wellness|recovery)\b/i.test(
      normalized,
    )
  ) {
    return { intent: "display_fit", signals };
  }
  if (privateReviewPattern.test(normalized)) {
    return { intent: "pricing_or_availability", signals };
  }
  return { intent: "general", signals };
}