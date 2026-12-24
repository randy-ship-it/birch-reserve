type Scene =
  | 'cover'
  | 'fitness'
  | 'studio'
  | 'open'
  | 'plunge'
  | 'hands'
  | 'door'
  | 'object'
  | 'reserve'
  | 'river'
  | 'orchard'
  | 'trusted'
  | 'club'
  | 'tea'

const ink = '#0F172A'
const paper = '#FAF9F6'
const line = '#E2E8F0'
const emerald = '#00B863'
const shark = '#0091DA'
const silver = '#94A3B8'

export function Plate({
  scene,
  className = '',
  label,
}: {
  scene: Scene
  className?: string
  label?: string
}) {
  return (
    <figure className={`relative overflow-hidden bg-card hairline ${className}`}>
      <svg viewBox="0 0 640 420" className="block h-full w-full" role="img" aria-label={label ?? 'Editorial architectural plate'}>
        <rect width="640" height="420" fill={paper} />
        {scene === 'cover' && <CoverArt />}
        {scene === 'fitness' && <RoomArt accent={emerald} title="FLOOR" />}
        {scene === 'studio' && <RoomArt accent={shark} title="STUDIO" />}
        {scene === 'open' && <OpenArt />}
        {scene === 'plunge' && <PlungeArt />}
        {scene === 'hands' && <HandsArt />}
        {scene === 'door' && <DoorArt />}
        {scene === 'object' && <ObjectArt />}
        {scene === 'reserve' && <ReserveArt />}
        {scene === 'river' && <RiverArt />}
        {scene === 'orchard' && <OrchardArt />}
        {scene === 'trusted' && <TrustedArt />}
        {scene === 'club' && <ClubArt />}
        {scene === 'tea' && <TeaArt />}
      </svg>
      {label ? (
        <figcaption className="absolute bottom-3 left-3 kicker bg-paper/90 px-2 py-1">{label}</figcaption>
      ) : null}
    </figure>
  )
}

function CoverArt() {
  return (
    <g>
      <rect x="0" y="0" width="640" height="420" fill="#F7F5F1" />
      <rect x="0" y="0" width="640" height="420" fill="#F4F7FB" opacity="0.55" />
      <path d="M0 268 C90 248 150 292 240 262 C340 228 430 278 640 236 L640 420 L0 420 Z" fill="#E4EDF5" />
      <path d="M0 318 C120 292 210 338 330 304 C450 270 530 318 640 292 L640 420 L0 420 Z" fill="#D5E2EE" />
      <path d="M70 250 C150 210 210 246 280 214" fill="none" stroke="#94A3B8" strokeWidth="1" />
      <path d="M390 300 C470 262 530 292 610 258" fill="none" stroke="#0091DA" strokeWidth="1.1" />
      <g transform="translate(214 78)">
        <rect x="36" y="78" width="176" height="168" fill="#FFFFFF" stroke={ink} strokeWidth="1.15" />
        <path d="M36 78 L124 22 L212 78" fill="#FFFFFF" stroke={ink} strokeWidth="1.15" />
        <rect x="58" y="104" width="34" height="46" fill="#F8FBFD" stroke={ink} strokeWidth="0.9" />
        <rect x="156" y="104" width="34" height="46" fill="#F8FBFD" stroke={ink} strokeWidth="0.9" />
        <rect x="58" y="166" width="34" height="46" fill="#F8FBFD" stroke={ink} strokeWidth="0.9" />
        <rect x="156" y="166" width="34" height="46" fill="#F8FBFD" stroke={ink} strokeWidth="0.9" />
        <rect x="108" y="176" width="32" height="70" fill="#FAF9F6" stroke={ink} strokeWidth="0.9" />
        <line x1="124" y1="22" x2="124" y2="8" stroke={ink} strokeWidth="1" />
        <circle cx="124" cy="6" r="2.4" fill={emerald} />
        <line x1="20" y1="246" x2="228" y2="246" stroke={ink} strokeWidth="1" />
      </g>
      <text x="32" y="42" fill={ink} fontFamily="Cormorant Garamond, serif" fontSize="26" letterSpacing="5">
        ROSEDALE
      </text>
      <text x="32" y="64" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="10" letterSpacing="2.4">
        LIMESTONE ELEVATION · PLATE 01
      </text>
    </g>
  )
}

function RoomArt({ accent, title }: { accent: string; title: string }) {
  return (
    <g>
      <rect x="48" y="48" width="544" height="324" fill="#FFFFFF" stroke={line} />
      <rect x="88" y="88" width="220" height="244" fill={paper} stroke={ink} strokeWidth="1" />
      <rect x="332" y="88" width="220" height="110" fill={paper} stroke={ink} strokeWidth="1" />
      <rect x="332" y="222" width="220" height="110" fill={paper} stroke={ink} strokeWidth="1" />
      <line x1="88" y1="210" x2="308" y2="210" stroke={ink} strokeWidth="1" />
      <circle cx="198" cy="148" r="18" fill="none" stroke={accent} strokeWidth="1.5" />
      <text x="88" y="390" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        {title}
      </text>
    </g>
  )
}

function OpenArt() {
  return (
    <g>
      <rect x="120" y="70" width="400" height="280" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <rect x="150" y="100" width="340" height="220" fill={paper} stroke={line} />
      <line x1="320" y1="140" x2="320" y2="280" stroke={silver} strokeWidth="1" />
      <line x1="250" y1="210" x2="390" y2="210" stroke={silver} strokeWidth="1" />
      <circle cx="320" cy="210" r="4" fill={emerald} />
      <text x="150" y="390" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        OPEN SLOT
      </text>
    </g>
  )
}

function PlungeArt() {
  return (
    <g>
      <ellipse cx="320" cy="250" rx="150" ry="70" fill="#E7F4FB" stroke={shark} strokeWidth="1.4" />
      <ellipse cx="320" cy="236" rx="118" ry="48" fill="#F7FBFE" stroke={ink} strokeWidth="1" />
      <rect x="250" y="90" width="140" height="70" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <circle cx="320" cy="125" r="6" fill={emerald} />
      <text x="48" y="390" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        COLD ROOM
      </text>
    </g>
  )
}

function HandsArt() {
  return (
    <g>
      <rect x="70" y="80" width="500" height="240" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <path d="M140 250 C200 160 280 160 320 220 C360 160 440 160 500 250" fill="none" stroke={ink} strokeWidth="1.4" />
      <circle cx="320" cy="168" r="10" fill="none" stroke={emerald} strokeWidth="1.5" />
      <text x="70" y="370" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        CLINICAL ROOM
      </text>
    </g>
  )
}

function DoorArt() {
  return (
    <g>
      <rect x="220" y="48" width="200" height="320" fill="#FFFFFF" stroke={ink} strokeWidth="1.2" />
      <rect x="248" y="78" width="144" height="250" fill={paper} stroke={ink} strokeWidth="1" />
      <circle cx="368" cy="210" r="4" fill={emerald} />
      <rect x="188" y="360" width="264" height="12" fill="#E7EEF5" />
      <text x="48" y="48" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        THE DOOR
      </text>
    </g>
  )
}

function ObjectArt() {
  return (
    <g>
      <rect x="160" y="150" width="320" height="18" fill={ink} />
      <rect x="190" y="168" width="18" height="120" fill={ink} />
      <rect x="432" y="168" width="18" height="120" fill={ink} />
      <rect x="230" y="110" width="180" height="40" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <circle cx="320" cy="130" r="4" fill={emerald} />
      <text x="48" y="390" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        OBJECT STUDY
      </text>
    </g>
  )
}

function ReserveArt() {
  return (
    <g>
      <rect x="90" y="70" width="460" height="260" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <rect x="120" y="100" width="180" height="200" fill={paper} stroke={line} />
      <rect x="330" y="100" width="190" height="90" fill={paper} stroke={line} />
      <rect x="330" y="210" width="190" height="90" fill={paper} stroke={line} />
      <text x="90" y="370" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        RESERVE FACADE
      </text>
    </g>
  )
}

function RiverArt() {
  return (
    <g>
      <rect x="0" y="0" width="640" height="420" fill="#F3F7FB" />
      <path d="M0 250 C160 210 240 290 360 240 C470 200 540 250 640 220 L640 420 L0 420 Z" fill="#D5E6F2" />
      <path d="M40 180 L120 110 L200 180 Z" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <rect x="70" y="180" width="100" height="70" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <text x="36" y="48" fill={ink} fontFamily="Cormorant Garamond, serif" fontSize="26">
        Elora
      </text>
    </g>
  )
}

function OrchardArt() {
  return (
    <g>
      <rect x="0" y="0" width="640" height="420" fill="#F7F8F4" />
      <path d="M0 300 L640 300 L640 420 L0 420 Z" fill="#E4EBD8" />
      {[80, 180, 280, 380, 480].map((x) => (
        <g key={x}>
          <rect x={x + 18} y="210" width="6" height="90" fill={ink} />
          <circle cx={x + 21} cy="190" r="34" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
        </g>
      ))}
      <text x="36" y="48" fill={ink} fontFamily="Cormorant Garamond, serif" fontSize="26">
        Niagara
      </text>
    </g>
  )
}

function TrustedArt() {
  return (
    <g>
      <rect x="80" y="90" width="480" height="220" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <line x1="80" y1="150" x2="560" y2="150" stroke={line} />
      <circle cx="120" cy="120" r="5" fill={emerald} />
      <text x="140" y="126" fill={ink} fontFamily="DM Sans, sans-serif" fontSize="14" letterSpacing="2">
        UNBRIBABLE
      </text>
      <text x="110" y="210" fill="#64748B" fontFamily="Libre Baskerville, serif" fontSize="18">
        The visit comes first.
      </text>
    </g>
  )
}

function ClubArt() {
  return (
    <g>
      <circle cx="250" cy="210" r="90" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <circle cx="390" cy="210" r="90" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <circle cx="320" cy="210" r="8" fill={emerald} />
      <text x="48" y="390" fill="#64748B" fontFamily="DM Sans, sans-serif" fontSize="12" letterSpacing="3">
        THE SPLIT
      </text>
    </g>
  )
}

function TeaArt() {
  return (
    <g>
      <rect x="60" y="60" width="520" height="300" fill="#FFFFFF" stroke={ink} strokeWidth="1" />
      <line x1="60" y1="110" x2="580" y2="110" stroke={line} />
      <line x1="60" y1="170" x2="580" y2="170" stroke={line} />
      <line x1="60" y1="230" x2="580" y2="230" stroke={line} />
      <line x1="60" y1="290" x2="580" y2="290" stroke={line} />
      <rect x="84" y="78" width="80" height="10" fill={shark} />
      <text x="84" y="150" fill={ink} fontFamily="DM Sans, sans-serif" fontSize="14">
        Permit · alteration · North Rosedale
      </text>
      <text x="84" y="210" fill={ink} fontFamily="DM Sans, sans-serif" fontSize="14">
        Committee of Adjustment · variance
      </text>
      <text x="84" y="270" fill={ink} fontFamily="DM Sans, sans-serif" fontSize="14">
        Development filing · public notice
      </text>
    </g>
  )
}
