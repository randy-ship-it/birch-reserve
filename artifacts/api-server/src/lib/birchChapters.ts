/**
 * Data-driven chapter configuration for The Birch neighbourhood editions.
 *
 * All expansion chapter figures are verified Statistics Canada 2021 Census
 * benchmarks. Pre-launch expansion chapters are strictly request-only with
 * zero public ad pricing, zero self-serve checkout, and zero fabricated GPS
 * tracking numbers.
 */

export type BirchChapterImage = {
  src: string;
  alt: string;
  width: number;
  height: number;
  objectPosition: string;
};

export type BirchChapterGalleryFrame = BirchChapterImage & {
  kicker: string;
  line: string;
};

export type BirchRetailStrip = {
  name: string;
  corridor: string;
  detail: string;
};

export type BirchExpansionChapterSlug = "forest-hill" | "leaside" | "lawrence-park";

export type BirchExpansionChapterConfig = {
  slug: BirchExpansionChapterSlug;
  name: string;
  publicationTitle: string;
  catchmentLabel: string;
  postalPrefixes: readonly string[];
  postalDisplay: string;
  postalOrList: string;
  areaTag: string;
  phaseLabel: string;
  phaseShort: string;
  coverStamp: string;
  editorialSplitLabel: string;
  editorialSplitDetail: string;
  preLaunchDropLabel: string;
  preferredIssues: readonly string[];
  groundLevelHomes: string;
  occupiedDwellings: string;
  avgHomeValue: string;
  avgHomeValueLabel: string;
  avgHhi: string;
  avgHhiLabel: string;
  censusSourceNote: string;
  retailStrips: readonly BirchRetailStrip[];
  pitchPlaceholder: string;
  showcase: {
    cover: BirchChapterImage;
    spread: BirchChapterImage & { captionLead: string; captionText: string };
    doorA: BirchChapterImage;
    doorB: BirchChapterImage;
    gallery: readonly [BirchChapterGalleryFrame, BirchChapterGalleryFrame, BirchChapterGalleryFrame];
  };
};

/**
 * Additional verified editorial images from the committed Rosedale Issue 01
 * photo set reused on expansion chapter pre-launch shells (always noindex).
 */
export const EXPANSION_CHAPTER_SHOWCASE_IMAGES = [
  "assets/img/still.jpg",
  "assets/img/studio.jpg",
  "assets/img/spa.jpg",
  "assets/img/pilates.jpg",
  "assets/img/physio.jpg",
  "assets/img/group.jpg",
  "assets/img/robe.jpg",
] as const;

export const BIRCH_EXPANSION_CHAPTERS: readonly BirchExpansionChapterConfig[] = [
  {
    slug: "forest-hill",
    name: "Forest Hill",
    publicationTitle: "The Birch, Forest Hill",
    catchmentLabel: "Forest Hill & Casa Loma",
    postalPrefixes: ["M5P", "M5R", "M4V"],
    postalDisplay: "M5P, M5R & M4V",
    postalOrList: "M5P, M5R, or M4V",
    areaTag: "Forest Hill · M5P, M5R & M4V",
    phaseLabel: "Phase 2A · Spring 2027 (Request-Only Pre-Launch)",
    phaseShort: "Phase 2A · Spring 2027",
    coverStamp: "PHASE 2A · SPRING 2027",
    editorialSplitLabel: "60 / 40",
    editorialSplitDetail: "60% editorial, 40% committed partner space",
    preLaunchDropLabel: "1,000-copy pre-launch drop",
    preferredIssues: [
      "Phase 2A Launch Issue (Spring 2027)",
      "Issue 02 (Late Spring 2027)",
      "Issue 03 (Summer 2027)",
      "Multi-issue reserve (3+ issues)",
    ],
    groundLevelHomes: "3,335",
    occupiedDwellings: "10,885",
    avgHomeValue: "$3.46M",
    avgHomeValueLabel: "Forest Hill South avg home value (#2 in GTA)",
    avgHhi: "$284K",
    avgHhiLabel: "Average household income (2021 Census)",
    censusSourceNote:
      "Statistics Canada, 2021 Census of Population and City of Toronto Neighbourhood Profiles (Forest Hill & Casa Loma · M5P, M5R, M4V). Ground-level freehold homes include single-detached, semi-detached, row, duplex, and other single-attached dwellings. Area-level benchmarks are not audience or campaign guarantees.",
    retailStrips: [
      {
        name: "Forest Hill Village (Spadina Rd)",
        corridor: "Spadina Road north of Lonsdale",
        detail:
          "Independent cafes, neighbourhood dining, wellness studios, and village retail at the centre of M5P.",
      },
      {
        name: "The Eglinton Way",
        corridor: "Eglinton Avenue West",
        detail:
          "Clinics, dental and skin practices, home design showrooms, and specialty neighbourhood counters.",
      },
      {
        name: "Dupont by the Castle BIA",
        corridor: "Dupont Street below Casa Loma",
        detail:
          "Bakeries, culinary rooms, architecture studios, and local services across M5R and M4V.",
      },
    ],
    pitchPlaceholder:
      "Seasonal in-home tasting menus and weekly nutrition prep for Forest Hill families",
    showcase: {
      cover: {
        src: "/editions/rosedale/01/assets/img/still.jpg",
        alt: "Birch branches in a clear glass vase beside a ceramic cup and folded editorial proofs in bright morning light",
        width: 1200,
        height: 1600,
        objectPosition: "50% 42%",
      },
      spread: {
        src: "/editions/rosedale/01/assets/img/studio.jpg",
        alt: "Sunlit tall-windowed architectural studio interior with pale oak floors",
        width: 1600,
        height: 1200,
        objectPosition: "50% 50%",
        captionLead: "60/40 Edition Format",
        captionText: "Local culture, dining, wellness & architecture",
      },
      doorA: {
        src: "/editions/rosedale/01/assets/img/objects.jpg",
        alt: "Sunlit ceramic, linen, and craft flatlay representing print spread placement",
        width: 1600,
        height: 1200,
        objectPosition: "50% 48%",
      },
      doorB: {
        src: "/editions/rosedale/01/assets/img/cafe.jpg",
        alt: "Neighbourhood specialist greeting a resident across a sunlit marble counter",
        width: 1600,
        height: 900,
        objectPosition: "50% 34%",
      },
      gallery: [
        {
          src: "/editions/rosedale/01/assets/img/home.jpg",
          alt: "Sunlit wellness studio with tall sash windows and linen treatment bed",
          width: 1600,
          height: 1200,
          objectPosition: "50% 45%",
          kicker: "Wellness & Recovery",
          line: "Physio, skin clinics, and private studios serving M5P, M5R & M4V.",
        },
        {
          src: "/editions/rosedale/01/assets/img/brunch.jpg",
          alt: "Bright marble brunch table with crusty sourdough, citrus salad, and morning coffee",
          width: 1600,
          height: 1200,
          objectPosition: "50% 50%",
          kicker: "Village Dining & The Table",
          line: "Independent counters, bakeries, and local tables from Spadina Rd to Eglinton.",
        },
        {
          src: "/editions/rosedale/01/assets/img/spa.jpg",
          alt: "Two neighbours in warm robes enjoying winter birch light beside an outdoor thermal pool",
          width: 1600,
          height: 1200,
          objectPosition: "50% 35%",
          kicker: "Escapes & Seasonal Living",
          line: "Weekend retreats, design notes, and neighbourhood architecture features.",
        },
      ],
    },
  },
  {
    slug: "leaside",
    name: "Leaside",
    publicationTitle: "The Birch, Leaside",
    catchmentLabel: "Leaside & Bennington Heights",
    postalPrefixes: ["M4G"],
    postalDisplay: "M4G",
    postalOrList: "M4G",
    areaTag: "Leaside · M4G",
    phaseLabel: "Phase 2A · Spring 2027 (Request-Only Pre-Launch)",
    phaseShort: "Phase 2A · Spring 2027",
    coverStamp: "PHASE 2A · SPRING 2027",
    editorialSplitLabel: "60 / 40",
    editorialSplitDetail: "60% editorial, 40% committed partner space",
    preLaunchDropLabel: "1,000-copy pre-launch drop",
    preferredIssues: [
      "Phase 2A Launch Issue (Spring 2027)",
      "Issue 02 (Late Spring 2027)",
      "Issue 03 (Summer 2027)",
      "Multi-issue reserve (3+ issues)",
    ],
    groundLevelHomes: "4,510",
    occupiedDwellings: "6,435",
    avgHomeValue: "$2.04M",
    avgHomeValueLabel: "Average home value (2021 Census)",
    avgHhi: "$284K",
    avgHhiLabel: "Average household income (2021 Census)",
    censusSourceNote:
      "Statistics Canada, 2021 Census of Population and City of Toronto Neighbourhood Profiles (Leaside & Bennington Heights · M4G). Ground-level freehold homes include single-detached, semi-detached, row, duplex, and other single-attached dwellings. Area-level benchmarks are not audience or campaign guarantees.",
    retailStrips: [
      {
        name: "Bayview Ave",
        corridor: "Bayview Avenue between Millwood and Eglinton",
        detail:
          "Walkable neighbourhood cafes, bakeries, boutiques, clinics, and studios anchoring M4G.",
      },
      {
        name: "Laird Dr",
        corridor: "Laird Drive corridor",
        detail:
          "Fitness studios, home design showrooms, specialty food markets, and family services.",
      },
      {
        name: "Mount Pleasant East",
        corridor: "Mount Pleasant East & Eglinton approaches",
        detail:
          "Independent dining, dental and wellness clinics, and daily neighbourhood stops.",
      },
    ],
    pitchPlaceholder:
      "Private strength coaching and post-rehab mobility sessions for Leaside households",
    showcase: {
      cover: {
        src: "/editions/rosedale/01/assets/img/pilates.jpg",
        alt: "Sunlit reformer Pilates studio beside tall windows overlooking trees",
        width: 1200,
        height: 1600,
        objectPosition: "50% 24%",
      },
      spread: {
        src: "/editions/rosedale/01/assets/img/dinner.jpg",
        alt: "Friends gathered around a bright neighbourhood dining table in natural light",
        width: 1600,
        height: 900,
        objectPosition: "50% 34%",
        captionLead: "60/40 Edition Format",
        captionText: "Local dining, movement, family wellness & home",
      },
      doorA: {
        src: "/editions/rosedale/01/assets/img/objects.jpg",
        alt: "Sunlit ceramic, linen, and craft flatlay representing print spread placement",
        width: 1600,
        height: 1200,
        objectPosition: "50% 48%",
      },
      doorB: {
        src: "/editions/rosedale/01/assets/img/cafe.jpg",
        alt: "Neighbourhood specialist greeting a resident across a sunlit marble counter",
        width: 1600,
        height: 900,
        objectPosition: "50% 34%",
      },
      gallery: [
        {
          src: "/editions/rosedale/01/assets/img/physio.jpg",
          alt: "Bright living room mobility and in-home physiotherapy session in morning light",
          width: 1600,
          height: 1200,
          objectPosition: "50% 25%",
          kicker: "Move & Recover",
          line: "Physio, athletic therapy, and private movement coaches across M4G.",
        },
        {
          src: "/editions/rosedale/01/assets/img/brunch.jpg",
          alt: "Bright marble brunch table with crusty sourdough, citrus salad, and morning coffee",
          width: 1600,
          height: 1200,
          objectPosition: "50% 50%",
          kicker: "Bayview & The Table",
          line: "Neighbourhood bakers, specialty grocers, and seasonal recipes.",
        },
        {
          src: "/editions/rosedale/01/assets/img/group.jpg",
          alt: "Four neighbours and a dog walking along a bright birch-lined trail",
          width: 1600,
          height: 1200,
          objectPosition: "50% 32%",
          kicker: "Neighbourhood Life",
          line: "Local notes, ravine trails, and vetted household specialists in Leaside.",
        },
      ],
    },
  },
  {
    slug: "lawrence-park",
    name: "Lawrence Park",
    publicationTitle: "The Birch, Lawrence Park",
    catchmentLabel: "Lawrence Park South",
    postalPrefixes: ["M4N", "M4R", "M5M"],
    postalDisplay: "M4N, M4R & M5M",
    postalOrList: "M4N, M4R, or M5M",
    areaTag: "Lawrence Park · M4N, M4R & M5M",
    phaseLabel: "Phase 2B · Summer 2027 (Request-Only Pre-Launch)",
    phaseShort: "Phase 2B · Summer 2027",
    coverStamp: "PHASE 2B · SUMMER 2027",
    editorialSplitLabel: "60 / 40",
    editorialSplitDetail: "60% editorial, 40% committed partner space",
    preLaunchDropLabel: "1,000-copy pre-launch drop",
    preferredIssues: [
      "Phase 2B Launch Issue (Summer 2027)",
      "Issue 02 (Early Fall 2027)",
      "Issue 03 (Late Fall 2027)",
      "Multi-issue reserve (3+ issues)",
    ],
    groundLevelHomes: "3,770",
    occupiedDwellings: "5,790",
    avgHomeValue: "$2.49M",
    avgHomeValueLabel: "Average home value (2021 Census)",
    avgHhi: "$366K",
    avgHhiLabel: "Average household income (#2 in Toronto)",
    censusSourceNote:
      "Statistics Canada, 2021 Census of Population and City of Toronto Neighbourhood Profiles (Lawrence Park South · M4N, M4R, M5M). Ground-level freehold homes include single-detached, semi-detached, row, duplex, and other single-attached dwellings. Area-level benchmarks are not audience or campaign guarantees.",
    retailStrips: [
      {
        name: "Yonge Street (Yonge Lawrence Village BIA)",
        corridor: "Yonge Street between Lawrence and Wanless",
        detail:
          "Independent dining, dental and wellness practices, boutiques, and village services in M4N and M4R.",
      },
      {
        name: "Mount Pleasant North",
        corridor: "Mount Pleasant Road north of Blythwood",
        detail:
          "Neighbourhood cafes, specialty markets, fitness studios, and home architecture offices.",
      },
    ],
    pitchPlaceholder:
      "In-home Pilates instruction and athletic recovery sessions for Lawrence Park residents",
    showcase: {
      cover: {
        src: "/editions/rosedale/01/assets/img/robe.jpg",
        alt: "Morning wellness ritual holding a warm ceramic cup beside birch trees",
        width: 1200,
        height: 1600,
        objectPosition: "50% 20%",
      },
      spread: {
        src: "/editions/rosedale/01/assets/img/group.jpg",
        alt: "Four neighbours and a dog walking along a bright birch-lined trail",
        width: 1600,
        height: 1200,
        objectPosition: "50% 34%",
        captionLead: "60/40 Edition Format",
        captionText: "Local culture, wellness, dining & architecture",
      },
      doorA: {
        src: "/editions/rosedale/01/assets/img/objects.jpg",
        alt: "Sunlit ceramic, linen, and craft flatlay representing print spread placement",
        width: 1600,
        height: 1200,
        objectPosition: "50% 48%",
      },
      doorB: {
        src: "/editions/rosedale/01/assets/img/cafe.jpg",
        alt: "Neighbourhood specialist greeting a resident across a sunlit marble counter",
        width: 1600,
        height: 900,
        objectPosition: "50% 34%",
      },
      gallery: [
        {
          src: "/editions/rosedale/01/assets/img/studio.jpg",
          alt: "Sunlit tall-windowed architectural studio interior with pale oak floors",
          width: 1600,
          height: 1200,
          objectPosition: "50% 50%",
          kicker: "Home & Design",
          line: "Architecture, interiors, and neighbourhood trades across M4N, M4R & M5M.",
        },
        {
          src: "/editions/rosedale/01/assets/img/brunch.jpg",
          alt: "Bright marble brunch table with crusty sourdough, citrus salad, and morning coffee",
          width: 1600,
          height: 1200,
          objectPosition: "50% 50%",
          kicker: "Yonge Lawrence & The Table",
          line: "Local bakers, neighbourhood dining, and seasonal culinary notes.",
        },
        {
          src: "/editions/rosedale/01/assets/img/spa.jpg",
          alt: "Two neighbours in warm robes enjoying winter birch light beside an outdoor thermal pool",
          width: 1600,
          height: 1200,
          objectPosition: "50% 35%",
          kicker: "Wellness & Escapes",
          line: "Recovery studios, weekend retreats, and private local specialists.",
        },
      ],
    },
  },
] as const;

const EXPANSION_CHAPTER_MAP = new Map<string, BirchExpansionChapterConfig>(
  BIRCH_EXPANSION_CHAPTERS.map((ch) => [ch.slug, ch]),
);

export function getBirchExpansionChapter(slug: string): BirchExpansionChapterConfig | null {
  return EXPANSION_CHAPTER_MAP.get(slug.trim().toLowerCase()) ?? null;
}

export function isBirchExpansionChapter(slug: string): boolean {
  return EXPANSION_CHAPTER_MAP.has(slug.trim().toLowerCase());
}
