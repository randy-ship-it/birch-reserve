import { labChecklist, longevityMarks, type SectionId } from '../data'

export function DataNuts({ onGo }: { onGo: (id: SectionId) => void }) {
  return (
    <div className="page-enter">
      <section className="bg-ink px-5 py-8 text-paper sm:px-8 sm:py-10">
        <p className="text-[11px] tracking-[0.16em] uppercase text-emerald">Data Nuts · Club preview</p>
        <h1 className="display mt-3 text-[52px] text-paper sm:text-[76px]">Longevity, without a private chart</h1>
        <p className="mt-5 max-w-2xl text-sm leading-6 text-silver">
          An anonymized dashboard template for the curious reader. The arcs are design marks. The lab names are
          a checklist. No personal reading is stored, shown, or implied.
        </p>
        <p className="mt-5 border border-emerald/40 px-3 py-2 text-sm tracking-[0.02em] text-emerald">
          Illustrative template · Zero personal data · Not medical advice
        </p>
        <p className="mt-3 text-sm text-silver">Coming to the Club & April&apos;s Reset & Longevity Issue</p>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {longevityMarks.map((mark) => (
            <article key={mark.id} className="border border-white/10 bg-white/5 p-4">
              <Radial arc={mark.arc} tone={mark.tone} label={mark.label} />
              <h2 className="display mt-4 text-3xl text-paper">{mark.label}</h2>
              <p className="mt-2 text-xs tracking-[0.12em] uppercase text-silver">{mark.note}</p>
              <Spark tone={mark.tone} />
            </article>
          ))}
        </div>

        <div className="mt-8 border border-white/10 p-5">
          <p className="text-[11px] tracking-[0.16em] uppercase text-shark">Lab checklist · placeholder names</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {labChecklist.map((name) => (
              <li key={name} className="border border-white/10 px-3 py-3">
                <p className="display text-2xl text-paper">{name}</p>
                <p className="mt-2 text-xs tracking-[0.12em] uppercase text-silver">Placeholder</p>
              </li>
            ))}
          </ul>
        </div>

        <button
          onClick={() => onGo('club')}
          className="mt-8 border border-paper px-4 py-3 text-xs tracking-[0.14em] uppercase text-paper"
        >
          See the Club preview
        </button>
      </section>
    </div>
  )
}

function Radial({ arc, tone, label }: { arc: number; tone: 'emerald' | 'shark'; label: string }) {
  const radius = 42
  const circ = 2 * Math.PI * radius
  const dash = (arc / 100) * circ
  const color = tone === 'emerald' ? '#00B863' : '#0091DA'
  return (
    <svg viewBox="0 0 120 120" className="mx-auto h-28 w-28" role="img" aria-label={`${label} illustrative arc`}>
      <circle cx="60" cy="60" r={radius} fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="8" />
      <circle
        cx="60"
        cy="60"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${dash} ${circ - dash}`}
        transform="rotate(-90 60 60)"
      />
      <circle cx="60" cy="60" r="4" fill={color} />
    </svg>
  )
}

function Spark({ tone }: { tone: 'emerald' | 'shark' }) {
  const color = tone === 'emerald' ? '#00B863' : '#0091DA'
  return (
    <svg viewBox="0 0 160 36" className="mt-4 h-9 w-full" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        points="0,24 18,20 36,26 54,14 72,18 90,10 108,16 126,8 144,12 160,6"
      />
    </svg>
  )
}
