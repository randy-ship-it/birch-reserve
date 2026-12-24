export type SectionId =
  | 'edition'
  | 'safety'
  | 'fitness'
  | 'recovery'
  | 'door'
  | 'exchange'
  | 'reserve'
  | 'escapes'
  | 'trusted'
  | 'club'

export const sections: { id: SectionId; label: string; folio: string }[] = [
  { id: 'edition', label: 'Edition', folio: '01' },
  { id: 'safety', label: 'Safety', folio: '02' },
  { id: 'fitness', label: 'Fitness', folio: '03' },
  { id: 'recovery', label: 'Recovery', folio: '04' },
  { id: 'door', label: 'At Your Door', folio: '05' },
  { id: 'exchange', label: 'Buy / Sell', folio: '06' },
  { id: 'reserve', label: 'Off-Market', folio: '07' },
  { id: 'escapes', label: 'Escapes', folio: '08' },
  { id: 'trusted', label: 'Trusted', folio: '09' },
  { id: 'club', label: 'The Club', folio: '10' },
]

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
  { id: 'fitness' as const, name: 'Fitness', cap: '3 Fitness', left: '1 open' },
  { id: 'recovery' as const, name: 'Recovery', cap: '3 Recovery', left: '1 open' },
  { id: 'exchange' as const, name: 'Buy / Sell', cap: '6 Buy/Sell', left: 'Member desk' },
  { id: 'reserve' as const, name: 'Off-Market', cap: '4 Off-Market', left: 'Request only' },
  { id: 'escapes' as const, name: 'Escapes', cap: '2 Escapes', left: '48 hours' },
  { id: 'door' as const, name: 'At Your Door', cap: '3 At Your Door', left: 'In home' },
  { id: 'trusted' as const, name: 'Trusted', cap: '8 Trusted', left: 'Unbribable' },
  { id: 'safety' as const, name: 'Safety', cap: 'Watch', left: 'Live demo' },
]

export type PinCategory =
  | 'Safety Walks'
  | 'Suspicious Activity'
  | 'Lighting / Path'
  | 'Traffic / Construction'
  | 'Coyote / Wildlife'

export type SafetyPin = {
  id: string
  category: PinCategory
  intersection: string
  note: string
  time: string
  x: number
  y: number
  tag: 'Demo Data' | 'Sample Preview'
}

export const seedPins: SafetyPin[] = [
  {
    id: 'p1',
    category: 'Lighting / Path',
    intersection: 'Glen Rd and South Dr',
    note: 'Path lamp reported dim after dusk. Format sample only.',
    time: 'Sample · 18:40',
    x: 348,
    y: 372,
    tag: 'Demo Data',
  },
  {
    id: 'p2',
    category: 'Coyote / Wildlife',
    intersection: 'Park Dr Reservation edge',
    note: 'Wildlife sighting logged at ravine lip. No exact address.',
    time: 'Sample · 06:15',
    x: 468,
    y: 248,
    tag: 'Demo Data',
  },
  {
    id: 'p3',
    category: 'Traffic / Construction',
    intersection: 'Mt Pleasant Rd and Roxborough',
    note: 'Lane narrowing for utility work. Sample pin.',
    time: 'Sample · 09:05',
    x: 392,
    y: 318,
    tag: 'Demo Data',
  },
  {
    id: 'p4',
    category: 'Suspicious Activity',
    intersection: 'Summerhill Ave and Yonge',
    note: 'Unattended parcel pattern noted for block review. Sample.',
    time: 'Sample · 21:10',
    x: 148,
    y: 286,
    tag: 'Demo Data',
  },
  {
    id: 'p5',
    category: 'Safety Walks',
    intersection: 'Summerhill Station to Highland Ave',
    note: 'Completed demo walk corridor. Fuzzy zone only.',
    time: 'Sample · 19:22',
    x: 210,
    y: 220,
    tag: 'Demo Data',
  },
]

export const intersections = [
  'Yonge St and Summerhill Ave',
  'Summerhill Ave and Glen Rd',
  'Mt Pleasant Rd and Roxborough St',
  'Glen Rd and South Dr',
  'Park Rd and Highland Ave',
  'St Clair Ave E and Avoca Ave',
  'Bloor St E and Sherbourne St',
  'Bayview Ave and Rosedale Valley Rd',
]

export const leaderboard = [
  { name: 'Block circle 04', badge: 'Ravine Lead', points: 86, tag: 'Demo Data' },
  { name: 'Household desk', badge: 'Block Steward', points: 64, tag: 'Demo Data' },
  { name: 'Path desk', badge: 'Pathfinder', points: 41, tag: 'Demo Data' },
  { name: 'You, this preview', badge: 'Observer', points: 12, tag: 'Demo Data' },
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
    slot: '3/3 Open for Founding Partner',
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
    title: 'South Rosedale house, private circulation',
    dek: 'A residential brief shown as format. No photograph of a real door. No closed-deal claim.',
    tag: 'Sample Brief · Illustrative Format',
  },
  {
    kind: 'Off-Market Residential Brief',
    title: 'North Rosedale garden lot',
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
      north: [71, 29],
      south: [48, 52],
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
      north: [40, 60],
      south: [58, 42],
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
      north: [74, 26],
      south: [83, 17],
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
      north: [58, 42],
      south: [61, 39],
    },
  },
]

export const overheard = [
  {
    item: 'A certain ravine bench has become the unofficial office of two people who never sit at the same time.',
    tag: 'Sample Format',
  },
  {
    item: 'Someone on the South Drive loop still waves at the streetcar as if it might wave back.',
    tag: 'Sample Format',
  },
  {
    item: 'A household on the north side has declared the recycling bin a design object. The block is divided.',
    tag: 'Sample Format',
  },
]

export const threeQuestions = [
  'What does a good Tuesday look like when nobody is watching?',
  'Which local habit would you defend in public?',
  'What should this chapter refuse to print?',
]
