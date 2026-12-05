/**
 * Audience search landing pages (Randy, Dec 5 2026, "Build the 5 search pages").
 * Server-rendered by routes/seoLanding.ts with the same shell tokens as the advertiser guides.
 *
 * Copy rules: public-safe, no metrics, reach or audience numbers, no company or portfolio size, no ownership
 * callouts, no hub or client names (examples are unnamed illustrative layouts), no guarantees, no em dashes.
 * Every CTA goes to /intake or to the two card buys ($190 CAD 7-day look, $490 CAD category placement).
 */

export type LandingFaq = { q: string; a: string };
export type LandingPage = {
  slug: string;
  eyebrow: string;
  title: string;
  description: string;
  h1: string;
  lede: string;
  /** Short label on the illustrative phone mock. */
  mockHub: string;
  mockSlots: string[];
  moments: { k: string; v: string }[];
  placements: { k: string; v: string }[];
  fits: string[];
  notFits: string[];
  /** Expandable detail blocks (details/summary). */
  details: { q: string; bullets: string[] }[];
  faq: LandingFaq[];
  related: { label: string; href: string }[];
};

export const LANDING_REVIEWED = "December 5, 2026";

/** Card buys already used across the site. */
export const BUY_LOOK_HREF = "/buycalc?sku=hold-190#reserve";
export const BUY_PLACEMENT_HREF = "/buycalc?sku=reserve-490#reserve";
export const quoteHref = (slug: string) => `/intake?ref=seo_${slug.replaceAll("-", "_")}`;

const PRIVACY_FAQ: LandingFaq = {
  q: "Is anyone's health data used?",
  a: "No. Placements are matched by hub and category, never by a person's health information. Reporting is aggregate only: views, clicks, visits to your link and promo-code use.",
};
const RX_FAQ: LandingFaq = {
  q: "Can I advertise a prescription product?",
  a: "No. We do not run prescription-drug promotion. Claims for everything else need to match your product licence or label, and Health Canada and Competition Act rules apply.",
};
const START_FAQ: LandingFaq = {
  q: "How do I start?",
  a: "Take a $190 CAD 7-day look, or a $490 CAD category placement, by card. For anything larger, request a quote. Nothing runs until an insertion order names the hub, the surface and the dates.",
};

export const LANDING_PAGES: LandingPage[] = [
  {
    slug: "physio-clinic-advertising-canada",
    eyebrow: "Physio and injury",
    title: "Advertise in physio and injury clinics in Canada | Birch Reserve",
    description: "Reach people while they're booking physio and injury care in Canada. Category-matched hub placements, no waiting-room clutter. Request a quote.",
    h1: "Advertising in physio and injury clinics, without the waiting-room clutter",
    lede: "Meet people the moment they book care for pain, injury or mobility, on the pages they use before and after the visit.",
    mockHub: "Physio hub",
    mockSlots: ["Booking confirmation", "Plan and exercises", "Recovery tools", "Thank-you card"],
    moments: [
      { k: "Booking", v: "They have just decided to do something about the pain." },
      { k: "Between visits", v: "They return to their plan, their exercises and the next appointment." },
      { k: "Buying", v: "Supports, tools and footwear get chosen while the plan is fresh." },
    ],
    placements: [
      { k: "Booking confirmation", v: "Right after a session is booked." },
      { k: "Member dashboard", v: "Beside the plan, between visits." },
      { k: "Hub home", v: "A branded tile in the category aisle." },
      { k: "Product page", v: "A sponsored card next to related recovery gear." },
    ],
    fits: ["Pain relief, non-prescription", "Supports and braces", "Footwear and orthotics", "Recovery tools", "Hydration", "Sleep and comfort"],
    notFits: ["Prescription drugs", "Products that compete with the hub's own care", "Cure or treatment claims"],
    details: [
      { q: "Where placements can run", bullets: ["Post-purchase and booking confirmation pages.", "Member dashboards.", "Hub home and product pages.", "Display on the hub's own web pages only. No screens or hardware."] },
      { q: "What we won't run", bullets: ["Prescription-drug promotion.", "Anything implying a clinician endorses the product.", "Products that compete with what the hub sells."] },
      { q: "Waiting-room screens versus hub pages", bullets: ["Screens reach people while they wait.", "Hub pages reach the same people on their phone, before and after the visit.", "Both can sit in one plan. Hub pages are sold by category."] },
    ],
    faq: [
      PRIVACY_FAQ,
      { q: "Do clinicians endorse the product?", a: "No, and we never imply it. Placements are clearly labelled as sponsored." },
      RX_FAQ,
      START_FAQ,
    ],
    related: [
      { label: "Clinic waiting-room advertising", href: "/clinic-waiting-room-advertising" },
      { label: "Advertise to recovery patients in Canada", href: "/advertise-to-recovery-patients-canada" },
      { label: "Recovery device advertising", href: "/recovery-device-advertising" },
      { label: "Gym advertising in Canada", href: "/gym-advertising-canada" },
    ],
  },
  {
    slug: "gym-advertising-canada",
    eyebrow: "Gyms and fitness",
    title: "Gym and fitness advertising in Canada | Birch Reserve",
    description: "Put protein, hydration and recovery brands in front of gym members right after they book training. Category-matched placements. Request a quote.",
    h1: "Reach gym members where they already train",
    lede: "Show up while members book training and plan recovery, inside the pages they already use.",
    mockHub: "Fitness hub",
    mockSlots: ["Class booking", "Member dashboard", "Fuel and recovery", "Thank-you card"],
    moments: [
      { k: "Just booked", v: "Training is on the calendar and the kit questions start." },
      { k: "Planning", v: "Recovery, fuel and hydration are part of the plan." },
      { k: "Deciding", v: "They pick what to buy before the next session." },
    ],
    placements: [
      { k: "Booking confirmation", v: "After a class or session is booked." },
      { k: "Member dashboard", v: "Alongside the member's schedule." },
      { k: "Hub home", v: "A branded tile in the category aisle." },
      { k: "Product page", v: "A sponsored card next to related gear." },
    ],
    fits: ["Protein and snacks", "Hydration", "Recovery gear", "Apparel and footwear", "Wearables", "Supplements where Health Canada allows"],
    notFits: ["Prescription drugs", "Competing memberships or programs", "Body-image pressure copy"],
    details: [
      { q: "Sampling versus placement", bullets: ["A table at the door reaches whoever walks past.", "A placement inside the hub reaches members while they plan, and stays a link they can return to.", "Many brands run both."] },
      { q: "Where placements can run", bullets: ["Booking confirmation and post-purchase pages.", "Member dashboards.", "Hub home and product pages."] },
      { q: "What we won't run", bullets: ["Prescription-drug promotion.", "Promised-result or before-and-after claims.", "Anything that competes with the hub's own offer."] },
    ],
    faq: [
      { q: "Do I need to be in the gym?", a: "No. Placements run on the hub's web pages, so there is no table, screen or hardware to organise." },
      PRIVACY_FAQ,
      RX_FAQ,
      START_FAQ,
    ],
    related: [
      { label: "Recovery brands", href: "/advertise-recovery-brands" },
      { label: "Food and nutrition brands", href: "/advertise-food-nutrition-brands" },
      { label: "Alternatives to Meta ads", href: "/meta-ads-alternatives-health-brands" },
      { label: "Physio clinic advertising", href: "/physio-clinic-advertising-canada" },
    ],
  },
  {
    slug: "advertise-to-new-moms-canada",
    eyebrow: "Postpartum and new parents",
    title: "Advertise to new moms in Canada, in the first weeks | Birch Reserve",
    description: "Reach new moms in the postpartum window, when they're shopping for recovery, feeding and comfort. Category-matched placements. Request a quote.",
    h1: "The postpartum window is short. Be there for it.",
    lede: "Timing beats targeting here. Show up when recovery, feeding and rest are on a new mom's mind.",
    mockHub: "Postpartum hub",
    mockSlots: ["Care booking", "Recovery plan", "Feeding and comfort", "Thank-you card"],
    moments: [
      { k: "Recovering", v: "Her own healing is on the list, often for the first time." },
      { k: "Feeding", v: "Pumps, nursing wear and routines get sorted fast." },
      { k: "Resting", v: "Sleep and comfort become the shopping list." },
    ],
    placements: [
      { k: "Booking confirmation", v: "After a care visit is booked." },
      { k: "Member dashboard", v: "Beside her recovery plan." },
      { k: "Hub home", v: "A branded tile in the category aisle." },
      { k: "Product page", v: "A sponsored card next to related essentials." },
    ],
    fits: ["Pumps and feeding", "Nursing and maternity wear", "Recovery kits", "Baby sleep", "Pelvic floor care", "Skin and comfort"],
    notFits: ["Prescription drugs", "Medical claims", "Pressure, fear or guilt copy"],
    details: [
      { q: "Why timing beats targeting", bullets: ["Needs change quickly in the first weeks.", "A placement on the right page meets her at the moment, with no profile built on her health.", "Category and hub do the matching."] },
      { q: "Care and tone", bullets: ["No medical claims.", "No urgency or pressure tactics.", "Creative gets a quick human review before it runs."] },
      { q: "Where placements can run", bullets: ["Booking confirmation and post-purchase pages.", "Member dashboards.", "Hub home and product pages."] },
    ],
    faq: [
      { q: "Do you target by pregnancy or health status?", a: "No. Placements are chosen by hub and category, never by anyone's health information." },
      PRIVACY_FAQ,
      RX_FAQ,
      START_FAQ,
    ],
    related: [
      { label: "Post-purchase ads for health brands", href: "/post-purchase-ads-health-brands" },
      { label: "Health and wellness retail media in Canada", href: "/health-wellness-retail-media-canada" },
      { label: "Menopause and midlife advertising", href: "/menopause-brand-advertising-canada" },
      { label: "Sleep brands", href: "/advertise-sleep-brands" },
    ],
  },
  {
    slug: "menopause-brand-advertising-canada",
    eyebrow: "Menopause and midlife",
    title: "Menopause and midlife brand advertising in Canada | Birch Reserve",
    description: "Reach women in perimenopause and menopause who are already booking care. Placements on a women's midlife health hub. Request a quote.",
    h1: "Reach women in midlife who are already looking for answers",
    lede: "Women's health brands often find ads flagged and auctions crowded. Here, placement is chosen by category, in context.",
    mockHub: "Midlife health hub",
    mockSlots: ["Care booking", "My plan", "Sleep and cooling", "Thank-you card"],
    moments: [
      { k: "Looking", v: "They are working out what is happening and what helps." },
      { k: "Booking", v: "They have taken a step and chosen care." },
      { k: "Trying", v: "Sleep, comfort and routine changes get tested." },
    ],
    placements: [
      { k: "Booking confirmation", v: "After a care visit is booked." },
      { k: "Member dashboard", v: "Beside the member's plan." },
      { k: "Hub home", v: "A branded tile in the category aisle." },
      { k: "Product page", v: "A sponsored card next to related products." },
    ],
    fits: ["Non-prescription relief", "Sleep", "Cooling", "Intimate care", "Supplements where Health Canada allows", "Strength and fitness"],
    notFits: ["Prescription drugs and hormone therapy", "Cure or treatment claims", "Fear-based copy"],
    details: [
      { q: "Why women's health ads get flagged", bullets: ["Ad platforms treat many women's health terms as sensitive.", "Review can be slow and inconsistent.", "Placements here still follow Health Canada and Competition Act rules. The difference is context and a human review, not looser standards."] },
      { q: "Rules we hold", bullets: ["Claims match your product licence or label.", "No prescription-drug promotion.", "Supplements only where Health Canada allows the claim."] },
      { q: "Where placements can run", bullets: ["Booking confirmation and post-purchase pages.", "Member dashboards.", "Hub home and product pages."] },
    ],
    faq: [
      { q: "Is perimenopause and menopause advertising allowed?", a: "Yes, for non-prescription products with claims that match your licence or label. We do not run prescription-drug promotion." },
      PRIVACY_FAQ,
      START_FAQ,
    ],
    related: [
      { label: "Alternatives to Meta ads", href: "/meta-ads-alternatives-health-brands" },
      { label: "Sleep brands", href: "/advertise-sleep-brands" },
      { label: "Advertise supplements in Canada", href: "/advertise-supplements-canada" },
      { label: "Advertise to new moms", href: "/advertise-to-new-moms-canada" },
    ],
  },
  {
    slug: "mens-health-advertising-canada",
    eyebrow: "Men's health",
    title: "Men's health advertising in Canada | Birch Reserve",
    description: "Men's health products get flagged on ad platforms. Reach men where they book care instead. Category-matched placements. Request a quote.",
    h1: "Men's health brands, without arguing with an ad bot",
    lede: "Reach men where they book care, so your product appears in context and creative is reviewed by a person.",
    mockHub: "Men's health hub",
    mockSlots: ["Care booking", "My plan", "Training and grooming", "Thank-you card"],
    moments: [
      { k: "Booking", v: "He has chosen to look after something he usually puts off." },
      { k: "Following up", v: "He returns to his plan and his next step." },
      { k: "Buying", v: "Grooming, training and wellness picks happen in context." },
    ],
    placements: [
      { k: "Booking confirmation", v: "After a care visit is booked." },
      { k: "Member dashboard", v: "Beside the member's plan." },
      { k: "Hub home", v: "A branded tile in the category aisle." },
      { k: "Product page", v: "A sponsored card next to related products." },
    ],
    fits: ["Grooming and hair care", "Pelvic floor care", "Training and recovery gear", "Sleep", "Supplements where Health Canada allows", "Skin care"],
    notFits: ["Prescription drugs", "Cure or treatment claims", "Shame-based copy"],
    details: [
      { q: "Why men's health ads get rejected", bullets: ["Topics like pelvic floor, hair and intimate health trip automated review.", "Rejections are often wording, not the product.", "Here a person reviews creative, and the same Health Canada claim rules still apply."] },
      { q: "What we won't run", bullets: ["Prescription-drug promotion.", "Promised-result claims.", "Shame or fear copy."] },
      { q: "Where placements can run", bullets: ["Booking confirmation and post-purchase pages.", "Member dashboards.", "Hub home and product pages."] },
    ],
    faq: [
      { q: "Does this get around platform rules?", a: "No. Your claims still have to match your licence or label and follow Health Canada and Competition Act rules. We simply review creative by hand and place it by category." },
      PRIVACY_FAQ,
      RX_FAQ,
      START_FAQ,
    ],
    related: [
      { label: "Alternatives to Meta ads", href: "/meta-ads-alternatives-health-brands" },
      { label: "Clinic waiting-room advertising", href: "/clinic-waiting-room-advertising" },
      { label: "Gym advertising in Canada", href: "/gym-advertising-canada" },
      { label: "Physio clinic advertising", href: "/physio-clinic-advertising-canada" },
    ],
  },
];

export const LANDING_PATHS = LANDING_PAGES.map((p) => `/${p.slug}`);
