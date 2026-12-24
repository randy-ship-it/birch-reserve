import { useEffect, useMemo, useState } from 'react'
import {
  intersections,
  leaderboard,
  seedPins,
  type PinCategory,
  type SafetyPin,
} from '../data'
import { SectionHead, Tag } from '../components/ui'

const filters: Array<'All' | PinCategory> = [
  'All',
  'Safety Walks',
  'Suspicious Activity',
  'Lighting / Path',
  'Traffic / Construction',
  'Coyote / Wildlife',
]

const route = [
  [118, 292],
  [150, 268],
  [188, 246],
  [230, 228],
  [276, 214],
  [322, 198],
  [368, 186],
  [414, 176],
]

type Walk = {
  code: string
  circle: string
  radius: string
  progress: number
  arrived: boolean
}

export function Safety({
  points,
  onPoints,
}: {
  points: number
  onPoints: (n: number) => void
}) {
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [pins, setPins] = useState<SafetyPin[]>(seedPins)
  const [selected, setSelected] = useState<SafetyPin | null>(seedPins[0])
  const [reportOpen, setReportOpen] = useState(false)
  const [walk, setWalk] = useState<Walk | null>(null)
  const [lookup, setLookup] = useState('')
  const [lookupResult, setLookupResult] = useState<string | null>(null)
  const [circle, setCircle] = useState('Household circle')
  const [radius, setRadius] = useState('250m zone')

  useEffect(() => {
    if (!walk || walk.arrived) return
    const id = window.setInterval(() => {
      setWalk((current) => {
        if (!current || current.arrived) return current
        const next = Math.min(100, current.progress + 4)
        return { ...current, progress: next, arrived: next >= 100 }
      })
    }, 280)
    return () => window.clearInterval(id)
  }, [walk])

  const visible = useMemo(
    () => (filter === 'All' ? pins : pins.filter((pin) => pin.category === filter)),
    [filter, pins],
  )

  const walker = pointOnRoute(walk?.progress ?? 0)

  function startWalk() {
    const code = `BRW-${Math.floor(1000 + Math.random() * 9000)}`
    setWalk({ code, circle, radius, progress: 0, arrived: false })
    onPoints(points + 4)
  }

  function lookupWalk() {
    const code = lookup.trim().toUpperCase()
    if (walk && code === walk.code) {
      setLookupResult(
        walk.arrived
          ? `${walk.code}: marked arrived safely inside a ${walk.radius}.`
          : `${walk.code}: walk in progress. Guardian view shows a moving zone, never a front door.`,
      )
      return
    }
    if (code === 'BRW-2048') {
      setLookupResult('BRW-2048: sample guardian view. Demo Data. Arrival zone 250m. No exact address.')
      return
    }
    setLookupResult('No active walk matches that code in this preview.')
  }

  return (
    <div className="page-enter">
      <SectionHead
        kicker="Neighbourhood Safety · Signature"
        title="The quiet watch"
        dek="A Rosedale map for walks, paths, and reports. Live front-door GPS is never broadcast to strangers. Arrival is a fuzzy zone."
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`border px-3 py-2 text-xs tracking-[0.12em] uppercase ${
              filter === item ? 'border-ink bg-ink text-paper' : 'border-hairline bg-card text-agate'
            }`}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="hairline bg-card lg:col-span-8">
          <RosedaleMap
            pins={visible}
            selectedId={selected?.id}
            onSelect={setSelected}
            walker={walk && !walk.arrived ? walker : walk?.arrived ? route[route.length - 1] : null}
            showZone={Boolean(walk)}
          />
        </div>
        <aside className="space-y-4 lg:col-span-4">
          <div className="hairline bg-card p-5">
            <p className="kicker">Selected pin</p>
            {selected ? (
              <>
                <h3 className="display mt-3 text-3xl">{selected.intersection}</h3>
                <p className="mt-2 text-sm text-agate">{selected.category}</p>
                <p className="mt-3 text-sm leading-6">{selected.note}</p>
                <p className="mt-3 text-xs text-silver">{selected.time}</p>
                <div className="mt-3">
                  <Tag>{selected.tag}</Tag>
                </div>
              </>
            ) : (
              <p className="mt-3 text-sm text-agate">Choose a pin on the map.</p>
            )}
            <button
              onClick={() => setReportOpen(true)}
              className="mt-5 w-full border border-ink bg-ink px-4 py-3 text-xs tracking-[0.14em] uppercase text-paper"
            >
              Drop a demo pin
            </button>
          </div>
          <div className="hairline bg-card p-5">
            <p className="kicker">Contributor status</p>
            <p className="display mt-2 text-4xl">{points}</p>
            <p className="text-sm text-agate">Preview points. Demo Data.</p>
          </div>
        </aside>
      </div>

      <section className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="hairline bg-card p-6">
          <p className="kicker">Privacy-safe Safety Walks</p>
          <h2 className="display mt-2 text-4xl">Start a demo walk</h2>
          <p className="mt-4 text-sm leading-6 text-ink/80">
            A live front door is a private fact. This console shares a walk code, a trusted circle, and a fuzzy
            arrival radius. Guardians see progress toward a zone. They do not see the house.
          </p>
          <label className="mt-5 block text-xs tracking-[0.14em] uppercase text-agate">Trusted circle</label>
          <select
            value={circle}
            onChange={(event) => setCircle(event.target.value)}
            className="mt-2 w-full border border-hairline bg-paper px-3 py-3"
          >
            <option>Household circle</option>
            <option>Block guardian circle</option>
            <option>Household and block</option>
          </select>
          <label className="mt-4 block text-xs tracking-[0.14em] uppercase text-agate">Fuzzy arrival radius</label>
          <select
            value={radius}
            onChange={(event) => setRadius(event.target.value)}
            className="mt-2 w-full border border-hairline bg-paper px-3 py-3"
          >
            <option>250m zone</option>
            <option>400m zone</option>
          </select>
          <button
            onClick={startWalk}
            className="mt-5 w-full border border-emerald bg-emerald px-4 py-3 text-xs tracking-[0.14em] uppercase text-white"
          >
            Start a Demo Safety Walk
          </button>
          {walk ? (
            <div className="mt-5 border-t border-hairline pt-4">
              <p className="kicker">Walk code</p>
              <p className="display mt-2 text-4xl">{walk.code}</p>
              <p className="mt-2 text-sm text-agate">
                {walk.circle} · {walk.radius} · Summerhill Station toward North Rosedale
              </p>
              <div className="mt-4 h-1 bg-hairline">
                <div className="h-1 bg-emerald" style={{ width: `${walk.progress}%` }} />
              </div>
              <p className="mt-3 text-sm">
                {walk.arrived ? 'Marked Arrived Safely' : `In motion · ETA about ${Math.max(1, Math.ceil((100 - walk.progress) / 12))} min`}
              </p>
              <div className="mt-3">
                <Tag>Demo Data</Tag>
              </div>
            </div>
          ) : null}
        </div>

        <div className="hairline bg-card p-6">
          <p className="kicker">Guardian lookup</p>
          <h2 className="display mt-2 text-4xl">Lookup Walk Code</h2>
          <p className="mt-4 text-sm leading-6 text-ink/80">
            Enter a walk code to see status. The sample guardian code is BRW-2048. Demo Data.
          </p>
          <input
            value={lookup}
            onChange={(event) => setLookup(event.target.value)}
            placeholder="BRW-2048"
            className="mt-5 w-full border border-hairline bg-paper px-3 py-3"
          />
          <button
            onClick={lookupWalk}
            className="mt-3 w-full border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase"
          >
            Check status
          </button>
          {lookupResult ? <p className="mt-4 text-sm leading-6">{lookupResult}</p> : null}
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-center gap-3">
          <p className="kicker">Contributor Status Leaderboard</p>
          <Tag>Demo Data</Tag>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          {leaderboard.map((row) => (
            <article key={row.name} className="hairline bg-card p-4">
              <p className="kicker">{row.badge}</p>
              <h3 className="display mt-3 text-3xl">{row.name}</h3>
              <p className="mt-2 text-sm text-agate">{row.points} sample points</p>
            </article>
          ))}
        </div>
      </section>

      {reportOpen ? (
        <ReportDrawer
          onClose={() => setReportOpen(false)}
          onSave={(pin) => {
            setPins((current) => [pin, ...current])
            setSelected(pin)
            setReportOpen(false)
            onPoints(points + 6)
          }}
        />
      ) : null}
    </div>
  )
}

function ReportDrawer({
  onClose,
  onSave,
}: {
  onClose: () => void
  onSave: (pin: SafetyPin) => void
}) {
  const [category, setCategory] = useState<PinCategory>('Lighting / Path')
  const [intersection, setIntersection] = useState(intersections[0])
  const [note, setNote] = useState('')

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/20">
      <button className="h-full flex-1" aria-label="Close report" onClick={onClose} />
      <form
        className="flex h-full w-full max-w-md flex-col border-l border-hairline bg-paper p-6"
        onSubmit={(event) => {
          event.preventDefault()
          const stamp = new Date()
          onSave({
            id: `local-${stamp.getTime()}`,
            category,
            intersection,
            note: note.trim() || 'Demo report with no personal detail.',
            time: `Preview · ${stamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
            x: 180 + Math.round(Math.random() * 360),
            y: 140 + Math.round(Math.random() * 280),
            tag: 'Demo Data',
          })
        }}
      >
        <p className="kicker">Waze-style reporter</p>
        <h2 className="display mt-2 text-4xl">Drop a demo pin</h2>
        <label className="mt-6 text-xs tracking-[0.14em] uppercase text-agate">Category</label>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value as PinCategory)}
          className="mt-2 border border-hairline bg-card px-3 py-3"
        >
          {filters.filter((item) => item !== 'All').map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <label className="mt-4 text-xs tracking-[0.14em] uppercase text-agate">Street intersection</label>
        <select
          value={intersection}
          onChange={(event) => setIntersection(event.target.value)}
          className="mt-2 border border-hairline bg-card px-3 py-3"
        >
          {intersections.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <label className="mt-4 text-xs tracking-[0.14em] uppercase text-agate">Short note</label>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          className="mt-2 border border-hairline bg-card px-3 py-3"
          placeholder="No names. No exact door."
        />
        <button className="mt-6 border border-ink bg-ink px-4 py-3 text-xs tracking-[0.14em] uppercase text-paper">
          Add pin to this preview
        </button>
        <button type="button" onClick={onClose} className="mt-3 text-xs tracking-[0.14em] uppercase text-agate">
          Cancel
        </button>
      </form>
    </div>
  )
}

function pointOnRoute(progress: number) {
  const t = Math.max(0, Math.min(1, progress / 100))
  const scaled = t * (route.length - 1)
  const index = Math.min(route.length - 2, Math.floor(scaled))
  const local = scaled - index
  const [x1, y1] = route[index]
  const [x2, y2] = route[index + 1]
  return [x1 + (x2 - x1) * local, y1 + (y2 - y1) * local]
}

function RosedaleMap({
  pins,
  selectedId,
  onSelect,
  walker,
  showZone,
}: {
  pins: SafetyPin[]
  selectedId?: string
  onSelect: (pin: SafetyPin) => void
  walker: number[] | null
  showZone: boolean
}) {
  return (
    <svg viewBox="0 0 800 560" className="block h-auto w-full" role="img" aria-label="Stylized Rosedale neighbourhood map">
      <rect width="800" height="560" fill="#FAF9F6" />
      <path d="M620 40 C700 80 760 160 770 260 C780 360 740 470 680 530 L800 560 L800 0 Z" fill="#E7EEF5" />
      <path d="M250 300 C310 340 360 390 430 430 C500 470 560 500 640 520" fill="none" stroke="#D9E4EF" strokeWidth="28" />
      <path d="M430 80 C470 140 500 190 560 230 C620 270 680 300 740 340" fill="none" stroke="#E7EEF5" strokeWidth="22" />
      <line x1="110" y1="20" x2="110" y2="540" stroke="#0F172A" strokeWidth="2" />
      <line x1="40" y1="70" x2="700" y2="70" stroke="#0F172A" strokeWidth="1.5" />
      <line x1="40" y1="500" x2="700" y2="500" stroke="#0F172A" strokeWidth="1.5" />
      <line x1="690" y1="40" x2="690" y2="530" stroke="#0F172A" strokeWidth="1.5" />
      <path d="M110 250 C220 230 300 270 390 250 C500 226 590 260 690 240" fill="none" stroke="#0091DA" strokeWidth="2" strokeDasharray="6 5" />
      <text x="128" y="318" fill="#64748B" fontSize="11" fontFamily="DM Sans, sans-serif">
        YONGE / SUMMERHILL
      </text>
      <text x="250" y="58" fill="#64748B" fontSize="11" fontFamily="DM Sans, sans-serif">
        ST CLAIR / MOORE PARK
      </text>
      <text x="250" y="528" fill="#64748B" fontSize="11" fontFamily="DM Sans, sans-serif">
        BLOOR ST E
      </text>
      <text x="548" y="292" fill="#64748B" fontSize="11" fontFamily="DM Sans, sans-serif">
        BAYVIEW / DON VALLEY
      </text>
      <text x="300" y="236" fill="#0091DA" fontSize="11" fontFamily="DM Sans, sans-serif">
        CP RAIL
      </text>
      <text x="168" y="148" fill="#0F172A" fontSize="18" fontFamily="Cormorant Garamond, serif">
        North Rosedale
      </text>
      <text x="168" y="448" fill="#0F172A" fontSize="18" fontFamily="Cormorant Garamond, serif">
        South Rosedale
      </text>
      <circle cx="118" cy="292" r="5" fill="#00B863" />
      <text x="128" y="288" fill="#0F172A" fontSize="11" fontFamily="DM Sans, sans-serif">
        Summerhill Station
      </text>
      <polyline
        points={route.map((point) => point.join(',')).join(' ')}
        fill="none"
        stroke="#00B863"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      {showZone ? <circle cx="430" cy="168" r="46" fill="rgba(0,145,218,0.08)" stroke="#0091DA" strokeWidth="1" /> : null}
      {pins.map((pin) => (
        <g key={pin.id} onClick={() => onSelect(pin)} className="cursor-pointer">
          <circle
            cx={pin.x}
            cy={pin.y}
            r={selectedId === pin.id ? 9 : 6}
            fill={pin.category === 'Safety Walks' ? '#00B863' : '#0091DA'}
            stroke="#FFFFFF"
            strokeWidth="2"
          />
        </g>
      ))}
      {walker ? <circle cx={walker[0]} cy={walker[1]} r="7" fill="#00B863" stroke="#0F172A" strokeWidth="1.5" /> : null}
    </svg>
  )
}
