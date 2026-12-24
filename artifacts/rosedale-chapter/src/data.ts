export type SectionId =
  | 'edition'
  | 'afternine'
  | 'datanuts'
  | 'safety'
  | 'fitness'
  | 'recovery'
  | 'door'
  | 'exchange'
  | 'reserve'
  | 'escapes'
  | 'trusted'
  | 'club'

export const sections: { id: SectionId; label: string; nav: string; folio: string }[] = [
  { id: 'edition', label: 'Edition', nav: 'Edition', folio: '01' },
  { id: 'afternine', label: 'After Nine', nav: 'After Nine', folio: '02' },
  { id: 'datanuts', label: 'Data Nuts', nav: 'Data Nuts', folio: '03' },
  { id: 'safety', label: 'Safety', nav: 'Safety', folio: '04' },
  { id: 'fitness', label: 'Fitness', nav: 'Fitness', folio: '05' },
  { id: 'recovery', label: 'Recovery', nav: 'Recovery', folio: '06' },
  { id: 'door', label: 'At Your Door', nav: 'Door', folio: '07' },
  { id: 'exchange', label: 'Buy / Sell', nav: 'Buy/Sell', folio: '08' },
  { id: 'reserve', label: 'Off-Market', nav: 'Reserve', folio: '09' },
  { id: 'escapes', label: 'Escapes', nav: 'Escapes', folio: '10' },
  { id: 'trusted', label: 'Trusted', nav: 'Trusted', folio: '11' },
  { id: 'club', label: 'The Club', nav: 'Club', folio: '12' },
]

export const themes2027 = [
  { month: 'Feb', title: 'Alpine & Escape' },
  { month: 'Mar', title: 'The Quiet Escape (feat. After Nine)' },
  { month: 'Apr', title: 'Reset & Longevity (feat. Data Nuts)' },
  { month: 'May', title: 'Patio & Garden' },
  { month: 'Jun', title: 'Summer Houses' },
  { month: 'Jul', title: 'On the Water' },
  { month: 'Aug', title: 'Slow Mornings' },
  { month: 'Sep', title: 'Back to Form' },
  { month: 'Oct', title: 'The Table' },
  { month: 'Nov', title: 'Warm Interiors' },
  { month: 'Dec', title: 'The Gift & Host Edit' },
  { month: 'Jan', title: 'Blank Slate' },
] as const

export const postalPrefixes = ['M4W', 'M4T', 'M4V', 'M4R', 'M5R', 'M4G', 'M4E'] as const

export const afterNineQuestions = [
  {
    id: 'q1',
    prompt: 'After nine, which invitation is harder to refuse?',
    a: 'A second glass at the kitchen table',
    b: 'A walk that ends under one good lamp',
  },
  {
    id: 'q2',
    prompt: 'The better late table?',
    a: 'Two people, and no speeches',
    b: 'The whole block, and a playlist with opinions',
  },
  {
    id: 'q3',
    prompt: 'What should stay off the record?',
    a: 'Who arrived last',
    b: 'Who left first',
  },
] as const

export const longevityMarks = [
  { id: 'sleep', label: 'Sleep', note: 'Template band', tone: 'emerald' as const, arc: 72 },
  { id: 'hrv', label: 'HRV', note: 'Template band', tone: 'shark' as const, arc: 58 },
  { id: 'vo2', label: 'VO2 Max', note: 'Template band', tone: 'emerald' as const, arc: 64 },
  { id: 'contrast', label: 'Sauna / Cold Plunge', note: 'Session template', tone: 'shark' as const, arc: 46 },
] as const

export const labChecklist = ['ApoB', 'hs-CRP', 'Fasting Insulin', 'Ferritin', 'Vitamin D'] as const

export const chapters = [
  { name: 'Rosedale', status: 'Active Pilot', order: '01' },
  { name: 'Moore Park', status: 'Coming Soon', order: '02' },
  { name: 'Forest Hill', status: 'Coming Soon', order: '03' },
  { name: 'North Toronto', status: 'Coming Soon', order: '04' },
  { name: 'The Beaches', status: 'Coming Soon', order: '05' },
] as const

export const expansionOrder = [
  'Rosedale',
  'Moore Park',
  'Forest Hill',
  'North Toronto',
  'The Beaches',
  'Lawrence Park',
  'Leaside',
  'The Annex',
  'Yorkville',
  'Summerhill',
] as const

export const readerStrip = [
  { id: 'afternine' as const, name: 'After Nine', cap: '18+ preview', left: 'Survey demo' },
  { id: 'datanuts' as const, name: 'Data Nuts', cap: 'Longevity', left: 'Template only' },
  { id: 'fitness' as const, name: 'Fitness', cap: '3 Fitness', left: '1 open' },
  { id: 'recovery' as const, name: 'Recovery', cap: '3 Recovery', left: '1 open' },
  { id: 'exchange' as const, name: 'Buy / Sell', cap: '6 Buy/Sell', left: 'Member desk' },
  { id: 'reserve' as const, name: 'Off-Market', cap: '4 Off-Market', left: 'Request only' },
  { id: 'escapes' as const, name: 'Escapes', cap: '2 Escapes', left: '48 hours' },
  { id: 'safety' as const, name: 'See You Home', cap: 'Phase 2', left: 'Coming soon' },
]

export const fitnessSlots = [
  {
    slot: '1/3 Reserve',
    title: 'Strength room, by appointment',
    dek: 'A quiet training floor held for members who prefer early hours and small rooms. Editorial vetting only.',
    specs: ['Cap of three per issue', 'No pay to rank', 'Neighbourhood access'],
    tag: 'Concept Slot',
    scene: 'fitness' as const,
  },
  {
    slot: '2/3 Concept Slot',
    title: 'Mobility and breath studio',
    dek: 'A format card for a studio that teaches slow strength, not spectacle. Name withheld until vetting closes.',
    specs: ['Small class ceiling', 'Ravine adjacent', 'Sample Preview'],
    tag: 'Concept Slot',
    scene: 'studio' as const,
  },
  {
    slot: '3/3 Open slot',
    title: 'The third chair is open',
    dek: 'One fitness place remains in Issue No. 01. Placement follows editorial review. Payment does not buy the slot.',
    specs: ['Open slot', 'Request via birchreserve.net', 'Limited'],
    tag: 'Sample Preview',
    scene: 'open' as const,
  },
]

export const recoverySlots = [
  {
    slot: '1/3',
    title: 'Cold and heat circuit',
    dek: 'Plunge, infrared, and a quiet room after. Specs describe the format, not a booked result.',
    specs: ['Cold plunge', 'Infrared', 'Unhurried change'],
    tag: 'Concept Slot',
    scene: 'plunge' as const,
  },
  {
    slot: '2/3',
    title: 'Hands-on recovery',
    dek: 'Physio and osteopathy held to a clinical standard. Booking intent opens a preview drawer only.',
    specs: ['Physio', 'Osteopathy', 'Mobility'],
    tag: 'Concept Slot',
    scene: 'hands' as const,
  },
  {
    slot: '3/3',
    title: 'Open recovery chair',
    dek: 'The third recovery place is unfilled. The editors will not invent a clinic to fill the page.',
    specs: ['Open slot', 'Editorial vetting', 'Limited'],
    tag: 'Sample Preview',
    scene: 'open' as const,
  },
]

export const doorSlots = [
  {
    slot: '1/3',
    title: 'In-home physiotherapy',
    dek: 'A clinician comes to the house. The card is a format, not a named practice.',
    tag: 'Concept Slot',
  },
  {
    slot: '2/3',
    title: 'Massage and recovery bodywork',
    dek: 'Table work brought upstairs, with the same quiet standard as the printed page.',
    tag: 'Concept Slot',
  },
  {
    slot: '3/3',
    title: 'Personal care at the door',
    dek: 'The third in-home place stays open until a vetted partner is ready.',
    tag: 'Sample Preview',
  },
]

export type ListingCategory =
  | 'Home & Design'
  | 'Wellness Gear'
  | 'Art & Collectibles'
  | 'Bikes / Auto'

export const listings = [
  {
    id: 'l1',
    category: 'Home & Design' as const,
    title: 'Limestone console, 1960s',
    condition: 'Very good. One faint ring, disclosed.',
    note: 'Pickup in the chapter. No street address shown.',
    tag: 'Sample Listing',
  },
  {
    id: 'l2',
    category: 'Home & Design' as const,
    title: 'Linen club chair, pair',
    condition: 'Excellent. Covers cleaned this season.',
    note: 'Member inquiry only. Sample format.',
    tag: 'Sample Listing',
  },
  {
    id: 'l3',
    category: 'Wellness Gear' as const,
    title: 'Oak reformer, studio length',
    condition: 'Good. Springs recently replaced.',
    note: 'Buyer collects. Illustrative listing.',
    tag: 'Sample Listing',
  },
  {
    id: 'l4',
    category: 'Wellness Gear' as const,
    title: 'Cedar plunge barrel',
    condition: 'Very good. Cover included.',
    note: 'Sample Listing. No price posted in this prototype.',
    tag: 'Sample Listing',
  },
  {
    id: 'l5',
    category: 'Art & Collectibles' as const,
    title: 'Ravine etching, framed',
    condition: 'Excellent. Paper clean, frame original.',
    note: 'Viewing by appointment in the preview desk.',
    tag: 'Sample Listing',
  },
  {
    id: 'l6',
    category: 'Bikes / Auto' as const,
    title: 'City bicycle, step-through',
    condition: 'Good. New tires. Bell works.',
    note: 'Sample Listing for the member exchange.',
    tag: 'Sample Listing',
  },
]

export const reserveBriefs = [
  {
    kind: 'Commercial Business for Sale',
    title: 'Neighbourhood service practice',
    dek: 'A discreet brief format for a going concern. No asking figure. No owner name.',
    tag: 'Sample Brief · Illustrative Format',
  },
  {
    kind: 'Boutique Retail Lease',
    title: 'Street-level room, Summerhill edge',
    dek: 'Lease brief with frontage notes only. Exact civic number withheld in this prototype.',
    tag: 'Sample Brief · Illustrative Format',
  },
  {
    kind: 'Off-Market Residential Brief',
    title: 'Rosedale house, private circulation',
    dek: 'A residential brief shown as format. No photograph of a real door. No closed-deal claim.',
    tag: 'Sample Brief · Illustrative Format',
  },
  {
    kind: 'Off-Market Residential Brief',
    title: 'Rosedale garden lot',
    dek: 'Fourth and final reserve card for Issue No. 01. Inquiry opens the request-only drawer.',
    tag: 'Sample Brief · Illustrative Format',
  },
]

export const escapes = [
  {
    place: 'Elora',
    hours: 'About 90 minutes west',
    title: 'Limestone, river air, an early table',
    dek: 'A 48-hour recovery weekend built around walking, water, and sleep. No rates are printed here.',
    packing: ['Walking shoes', 'Light wool', 'A paper book', 'Swim layer'],
    ritual: [
      { when: 'Friday, late afternoon', what: 'Leave the city before the ravine goes dark.' },
      { when: 'Saturday, morning', what: 'River walk, then a long breakfast with no agenda.' },
      { when: 'Saturday, afternoon', what: 'Quiet room. Heat, then cold water if the house allows.' },
      { when: 'Sunday, noon', what: 'Return before the Sunday traffic thickens.' },
    ],
    tag: 'Sample Preview',
    scene: 'river' as const,
  },
  {
    place: 'Niagara-on-the-Lake',
    hours: 'About two hours south',
    title: 'Orchard roads and a slower clock',
    dek: 'The second escape in this issue. Distance is a guide. No hotel claim and no invented tariff.',
    packing: ['Flat shoes', 'A light coat', 'Notebook', 'Evening layer'],
    ritual: [
      { when: 'Friday, evening', what: 'Arrive, unpack, walk one block with no destination.' },
      { when: 'Saturday, morning', what: 'Market hour, then a garden path.' },
      { when: 'Saturday, dusk', what: 'Early supper. Screens down.' },
      { when: 'Sunday, morning', what: 'One last walk. Home by afternoon.' },
    ],
    tag: 'Sample Preview',
    scene: 'orchard' as const,
  },
]

export const trustedPicks = [
  { title: 'Morning table', note: 'Held for an unbribable breakfast pick. Name withheld until the visit is complete.', tag: 'Sample Preview' },
  { title: 'Ravine outfitter', note: 'Editorial chair for a shop that serves walkers. Not for sale.', tag: 'Sample Preview' },
  { title: 'Book and paper room', note: 'A quiet retail pick, still in review.', tag: 'Sample Preview' },
  { title: 'Neighbourhood florist', note: 'Format card only. No unverified praise.', tag: 'Sample Preview' },
  { title: 'Repair bench', note: 'Shoes, lamps, small furniture. Editors still calling.', tag: 'Sample Preview' },
  { title: 'Corner grocer', note: 'Held open. The pledge forbids a paid ranking.', tag: 'Sample Preview' },
]

export const partnerDisplay = [
  { title: 'House Display · Calm Joints', note: 'Partner Display. In-home joint care at calmjoints.org.', tag: 'Partner Display' },
  { title: 'House Display · Scale Health', note: 'Partner Display. Member wellness desk at scalehealth.ca.', tag: 'Partner Display' },
]

export const polls = [
  {
    id: 'poll-1',
    question: 'Saturday morning: ravine walk, or Summerhill coffee first?',
    a: 'Ravine first',
    b: 'Coffee first',
    baseline: {
      men: [62, 38],
      women: [54, 46],
    },
  },
  {
    id: 'poll-2',
    question: 'The correct dog on Highland: a quiet hound, or a small determined terrier?',
    a: 'Quiet hound',
    b: 'Determined terrier',
    baseline: {
      men: [44, 56],
      women: [51, 49],
    },
  },
  {
    id: 'poll-3',
    question: 'Guest arrival: shoes off at the door, or shoes on until the drawing room?',
    a: 'Shoes off',
    b: 'Shoes on',
    baseline: {
      men: [77, 23],
      women: [81, 19],
    },
  },
  {
    id: 'poll-4',
    question: 'Winter uniform: a proper coat, or the same navy fleece every year?',
    a: 'Proper coat',
    b: 'Navy fleece',
    baseline: {
      men: [49, 51],
      women: [66, 34],
    },
  },
]

export const overheard = [
  {
    item: 'A certain ravine bench has become the unofficial office of two people who never sit at the same time.',
    tag: 'Sample Format',
  },
  {
    item: 'Someone on the ravine loop still waves at the streetcar as if it might wave back.',
    tag: 'Sample Format',
  },
  {
    item: 'A household on the chapter has declared the recycling bin a design object. The block is divided.',
    tag: 'Sample Format',
  },
]

export const threeQuestions = [
  'What does a good Tuesday look like when nobody is watching?',
  'Which local habit would you defend in public?',
  'What should this chapter refuse to print?',
]
