import { useState } from 'react'
import {
  doorSlots,
  escapes,
  fitnessSlots,
  listings,
  partnerDisplay,
  recoverySlots,
  reserveBriefs,
  trustedPicks,
  type ListingCategory,
} from '../data'
import { Plate } from '../components/Plates'
import { SectionHead, Tag } from '../components/ui'

export function Fitness({ onSponsor }: { onSponsor: () => void }) {
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Fitness · Curated cap 3"
        title="Three rooms only"
        dek="Editorial vetting. No pay to rank. Issue No. 01 holds three fitness places and no more."
      />
      <div className="grid gap-5 lg:grid-cols-3">
        {fitnessSlots.map((slot) => (
          <article key={slot.slot} className="hairline bg-card">
            <Plate scene={slot.scene} className="aspect-[4/3] border-0 border-b border-hairline" />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="kicker">{slot.slot}</p>
                <Tag>{slot.tag}</Tag>
              </div>
              <h2 className="display mt-4 text-4xl">{slot.title}</h2>
              <p className="mt-3 text-sm leading-6 text-ink/80">{slot.dek}</p>
              <ul className="mt-4 space-y-1 text-xs tracking-[0.08em] uppercase text-agate">
                {slot.specs.map((spec) => (
                  <li key={spec}>{spec}</li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
      <button onClick={onSponsor} className="mt-8 border border-ink px-5 py-3 text-xs tracking-[0.14em] uppercase">
        Ask about the open slot
      </button>
    </div>
  )
}

export function Recovery() {
  const [open, setOpen] = useState<string | null>(null)
  const active = recoverySlots.find((slot) => slot.title === open)
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Recovery · Curated cap 3"
        title="After the effort"
        dek="Cold plunge, physio, osteopathy, infrared, mobility. Three editorial slots. Booking intent stays a preview."
      />
      <div className="grid gap-5 lg:grid-cols-3">
        {recoverySlots.map((slot) => (
          <article key={slot.slot} className="hairline bg-card">
            <Plate scene={slot.scene} className="aspect-[4/3] border-0 border-b border-hairline" />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="kicker">{slot.slot}</p>
                <Tag>{slot.tag}</Tag>
              </div>
              <h2 className="display mt-4 text-4xl">{slot.title}</h2>
              <p className="mt-3 text-sm leading-6 text-ink/80">{slot.dek}</p>
              <p className="mt-4 text-xs tracking-[0.12em] uppercase text-agate">{slot.specs.join(' · ')}</p>
              <button
                onClick={() => setOpen(slot.title)}
                className="mt-5 border border-ink px-4 py-2 text-xs tracking-[0.14em] uppercase"
              >
                Booking intent preview
              </button>
            </div>
          </article>
        ))}
      </div>
      {active ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/20">
          <button className="h-full flex-1" aria-label="Close booking preview" onClick={() => setOpen(null)} />
          <aside className="h-full w-full max-w-md border-l border-hairline bg-paper p-6">
            <p className="kicker">Booking intent preview</p>
            <h2 className="display mt-3 text-4xl">{active.title}</h2>
            <p className="mt-4 text-sm leading-6 text-ink/80">
              This drawer records interest inside the prototype only. No calendar is held, no payment is taken,
              and no clinic phone is invented.
            </p>
            <div className="mt-4">
              <Tag>{active.tag}</Tag>
            </div>
            <button onClick={() => setOpen(null)} className="mt-8 border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase">
              Close preview
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  )
}

export function Door() {
  return (
    <div className="page-enter">
      <SectionHead
        kicker="At Your Door · Curated cap 3"
        title="Care that comes upstairs"
        dek="In-home physio, massage, recovery bodywork, and personal care brought to Rosedale houses. Three places."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        {doorSlots.map((slot) => (
          <article key={slot.slot} className="hairline bg-card p-6">
            <div className="flex items-center justify-between">
              <p className="kicker">{slot.slot}</p>
              <Tag>{slot.tag}</Tag>
            </div>
            <h2 className="display mt-4 text-4xl">{slot.title}</h2>
            <p className="mt-3 text-sm leading-6 text-ink/80">{slot.dek}</p>
          </article>
        ))}
      </div>
      <section className="mt-8 grid items-stretch gap-0 hairline bg-card lg:grid-cols-2">
        <Plate scene="door" className="aspect-[4/3] border-0 lg:aspect-auto" />
        <div className="p-8">
          <p className="kicker">Editorial display</p>
          <h2 className="display mt-3 text-5xl">Calm Joints</h2>
          <p className="serif mt-4 text-[16px] leading-7 text-ink/80">
            A house display for joint care that can come to the door. The paper names the desk and the site.
            It does not invent a clinical result.
          </p>
          <a
            href="https://calmjoints.org"
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-block border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase"
          >
            calmjoints.org
          </a>
        </div>
      </section>
    </div>
  )
}

const listingFilters: Array<'All' | ListingCategory> = [
  'All',
  'Home & Design',
  'Wellness Gear',
  'Art & Collectibles',
  'Bikes / Auto',
]

export function Exchange() {
  const [filter, setFilter] = useState<(typeof listingFilters)[number]>('All')
  const [inquiry, setInquiry] = useState<string | null>(null)
  const visible = filter === 'All' ? listings : listings.filter((item) => item.category === filter)
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Buy / Sell · Member-vetted exchange · Cap 6"
        title="The quiet exchange"
        dek="Neighbourhood objects, shown like a small auction house. Six sample listings. Inquiry stays private."
      />
      <div className="mb-6 flex flex-wrap gap-2">
        {listingFilters.map((item) => (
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
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((item) => (
          <article key={item.id} className="hairline bg-card">
            <Plate scene="object" className="aspect-[16/10] border-0 border-b border-hairline" />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="kicker">{item.category}</p>
                <Tag>{item.tag}</Tag>
              </div>
              <h2 className="display mt-3 text-3xl">{item.title}</h2>
              <p className="mt-3 text-sm text-ink/80">{item.condition}</p>
              <p className="mt-2 text-sm text-agate">{item.note}</p>
              <button
                onClick={() => setInquiry(item.title)}
                className="mt-5 border border-ink px-4 py-2 text-xs tracking-[0.14em] uppercase"
              >
                Private inquiry
              </button>
            </div>
          </article>
        ))}
      </div>
      {inquiry ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-ink/20">
          <button className="h-full flex-1" aria-label="Close inquiry" onClick={() => setInquiry(null)} />
          <aside className="h-full w-full max-w-md border-l border-hairline bg-paper p-6">
            <p className="kicker">Private inquiry drawer</p>
            <h2 className="display mt-3 text-4xl">{inquiry}</h2>
            <p className="mt-4 text-sm leading-6">
              This prototype does not collect a phone, an email, or a payment. A real inquiry would be routed
              by the member desk after the chapter opens.
            </p>
            <div className="mt-4">
              <Tag>Sample Listing</Tag>
            </div>
            <button onClick={() => setInquiry(null)} className="mt-8 border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase">
              Close
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  )
}

export function Reserve({ onNda }: { onNda: () => void }) {
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Off-Market & Reserve · Cap 4"
        title="Held off the street"
        dek="Commercial businesses, boutique leases, and off-market residential briefs. Four cards. Every inquiry is request only."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {reserveBriefs.map((brief) => (
          <article key={brief.title} className="hairline bg-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="kicker">{brief.kind}</p>
              <Tag>{brief.tag}</Tag>
            </div>
            <h2 className="display mt-4 text-4xl">{brief.title}</h2>
            <p className="mt-3 text-sm leading-6 text-ink/80">{brief.dek}</p>
            <button onClick={onNda} className="mt-6 border border-ink px-4 py-2 text-xs tracking-[0.14em] uppercase">
              Request NDA or callback
            </button>
          </article>
        ))}
      </div>
    </div>
  )
}

export function Escapes() {
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Wellness Travel · 48 Hours Out · Cap 2"
        title="Two hours, then quiet"
        dek="Weekend recovery within about two hours of Toronto. Packing notes and a 48-hour ritual. No rates."
      />
      <div className="space-y-8">
        {escapes.map((escape) => (
          <article key={escape.place} className="grid gap-0 hairline bg-card lg:grid-cols-12">
            <div className="lg:col-span-5">
              <Plate scene={escape.scene} className="h-full min-h-[280px] border-0" />
            </div>
            <div className="p-6 lg:col-span-7 lg:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <p className="kicker">{escape.hours}</p>
                <Tag>{escape.tag}</Tag>
              </div>
              <h2 className="display mt-3 text-5xl">{escape.place}</h2>
              <p className="mt-2 font-display text-2xl italic">{escape.title}</p>
              <p className="mt-4 text-sm leading-6 text-ink/80">{escape.dek}</p>
              <p className="kicker mt-6">Packing notes</p>
              <p className="mt-2 text-sm text-agate">{escape.packing.join(' · ')}</p>
              <ol className="mt-6 space-y-3">
                {escape.ritual.map((step) => (
                  <li key={step.when} className="border-t border-hairline pt-3">
                    <p className="text-xs tracking-[0.12em] uppercase text-agate">{step.when}</p>
                    <p className="mt-1 text-sm">{step.what}</p>
                  </li>
                ))}
              </ol>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}

export function Trusted() {
  const [lane, setLane] = useState<'picks' | 'partner'>('picks')
  return (
    <div className="page-enter">
      <SectionHead
        kicker="Trusted Businesses · Cap 8"
        title="Local favourites"
        dek="Unbribable editorial picks are never for sale. Partner Display is labelled as sponsored."
      />
      <div className="mb-6 flex flex-wrap gap-2">
        <button
          onClick={() => setLane('picks')}
          className={`border px-4 py-2 text-xs tracking-[0.12em] uppercase ${lane === 'picks' ? 'border-ink bg-ink text-paper' : 'border-hairline bg-card'}`}
        >
          Unbribable Editorial Picks
        </button>
        <button
          onClick={() => setLane('partner')}
          className={`border px-4 py-2 text-xs tracking-[0.12em] uppercase ${lane === 'partner' ? 'border-ink bg-ink text-paper' : 'border-hairline bg-card'}`}
        >
          Partner Display
        </button>
      </div>
      {lane === 'picks' ? (
        <>
          <div className="mb-6 hairline bg-card p-6">
            <p className="kicker">The Unbribable Pledge</p>
            <p className="serif mt-3 max-w-3xl text-[16px] leading-7">
              A pick is earned by a visit, a standard, and a refusal to sell the ranking. Payment cannot move a
              name onto this list. Empty chairs stay empty until the editors are ready.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {trustedPicks.map((pick) => (
              <article key={pick.title} className="hairline bg-card p-5">
                <Tag>{pick.tag}</Tag>
                <h2 className="display mt-4 text-3xl">{pick.title}</h2>
                <p className="mt-3 text-sm leading-6 text-ink/80">{pick.note}</p>
              </article>
            ))}
          </div>
        </>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {partnerDisplay.map((card) => (
            <article key={card.title} className="hairline bg-card p-6">
              <Tag>{card.tag}</Tag>
              <h2 className="display mt-4 text-4xl">{card.title}</h2>
              <p className="mt-3 text-sm leading-6 text-ink/80">{card.note}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
