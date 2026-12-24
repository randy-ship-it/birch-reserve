import { useState } from 'react'
import { circulation, masthead } from '../config'
import { chapters, expansionOrder, readerStrip, themes2027, type SectionId } from '../data'
import { Plate } from '../components/Plates'
import { Tag } from '../components/ui'

export function Edition({
  onGo,
  onSponsor,
  member,
  onMember,
}: {
  onGo: (id: SectionId) => void
  onSponsor: () => void
  member: boolean
  onMember: (value: boolean) => void
}) {
  const [gate, setGate] = useState(false)

  return (
    <div className="page-enter">
      <section className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden bg-ink">
        <img
          src="/images/rosedale-aerial-2025.jpg"
          alt="Aerial panorama of Rosedale and Moore Park, Toronto, 2025"
          className="block h-[52vh] min-h-[320px] w-full object-cover object-center sm:h-[64vh]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/35 to-ink/10" />
        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1440px] px-4 pb-8 sm:px-6 sm:pb-10">
          <p className="text-[11px] tracking-[0.12em] text-emerald">{masthead.chapter}</p>
          <h1 className="display mt-3 text-[72px] text-paper sm:text-[112px] lg:text-[140px]">{masthead.mark}</h1>
          <p className="mt-3 max-w-xl font-display text-2xl italic text-paper sm:text-3xl">{masthead.tagline}</p>
          <p className="mt-3 text-sm tracking-[0.08em] text-silver">{masthead.issue}</p>
        </div>
      </section>
      <p className="border-b border-hairline py-3 text-xs leading-5 text-agate">
        {masthead.photoCredit}.{' '}
        <a href={masthead.photoSource} target="_blank" rel="noreferrer" className="text-shark">
          Source file
        </a>
        . Real 2025 aerial of Rosedale and Moore Park. Not a generated estate.
      </p>

      <section className="grid items-end gap-8 border-b border-hairline py-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="kicker mb-4">One chapter</p>
          <h2 className="display text-5xl sm:text-6xl">Rosedale, held as one</h2>
          <p className="serif mt-5 max-w-xl text-[16px] leading-7 text-ink/80">
            A member-first neighbourhood paper for wellness, the quiet life between the ravines, and the intel a
            household actually uses. Issue 01 is the February 2027 Alpine and Escape Issue. Rosedale is printed
            as M4W and M4T together.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Tag>{masthead.editionLine}</Tag>
            <Tag>Limited run</Tag>
            <Tag>Sample Preview</Tag>
          </div>
        </div>
        <div className="bark hairline bg-card p-6 lg:col-span-5">
          <p className="kicker">Silver birch</p>
          <p className="display mt-3 text-4xl">Bark, ink, and a clear sky</p>
          <p className="mt-3 text-sm leading-6 text-agate">
            The chapter mark is paper, ink, emerald, and shark blue. The photograph above is the neighbourhood
            itself.
          </p>
        </div>
      </section>

      <section className="border-b border-hairline py-8">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="kicker">2027 Themes</p>
            <h2 className="display mt-2 text-4xl">Twelve issues, one year</h2>
          </div>
        </div>
        <div className="nav-scroll flex gap-2 overflow-x-auto pb-2">
          {themes2027.map((theme) => (
            <article key={theme.month} className="min-w-[168px] shrink-0 border border-hairline bg-card px-3 py-3">
              <p className="text-[10px] tracking-[0.16em] uppercase text-emerald">{theme.month}</p>
              <p className="mt-2 text-sm leading-5 text-ink">{theme.title}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="grid gap-6 border-b border-hairline py-10 md:grid-cols-3">
        <div>
          <p className="kicker">Colophon</p>
          <p className="display mt-3 text-5xl">{circulation.coreDoors}</p>
          <p className="mt-2 text-sm text-agate">{circulation.coreLabel}</p>
        </div>
        <div>
          <p className="kicker">Wider chapter</p>
          <p className="display mt-3 text-5xl">{circulation.combinedDoors}</p>
          <p className="mt-2 text-sm text-agate">{circulation.combinedLabel}</p>
        </div>
        <div>
          <p className="kicker">Source note</p>
          <p className="mt-3 text-sm leading-6 text-agate">{circulation.source}</p>
        </div>
      </section>

      <section className="border-b border-hairline py-10">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <p className="kicker">Chapters</p>
            <h2 className="display mt-2 text-4xl">Where the paper goes next</h2>
          </div>
          <p className="hidden max-w-xs text-right text-xs leading-5 text-agate md:block">
            Working expansion order: {expansionOrder.join(', ')}.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {chapters.map((chapter) => (
            <article key={chapter.name} className="hairline bg-card p-4">
              <p className="kicker">{chapter.order}</p>
              <h3 className="display mt-3 text-3xl">{chapter.name}</h3>
              <p className={`mt-3 text-xs tracking-[0.14em] uppercase ${chapter.status === 'Active Pilot' ? 'text-emerald' : 'text-agate'}`}>
                {chapter.status}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-b border-hairline py-10">
        <p className="kicker">Issue No. 01 Reader Strip</p>
        <h2 className="display mt-2 text-4xl">The rooms in this issue</h2>
        <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {readerStrip.map((item) => (
            <button
              key={item.id}
              onClick={() => onGo(item.id)}
              className="hairline bg-card p-5 text-left transition-colors hover:border-ink"
            >
              <p className="kicker">{item.cap}</p>
              <p className="display mt-3 text-3xl">{item.name}</p>
              <p className="mt-3 text-sm text-agate">{item.left}</p>
            </button>
          ))}
        </div>
      </section>

      <section className="grid gap-4 border-b border-hairline py-10 lg:grid-cols-2">
        <button onClick={() => onGo('afternine')} className="bg-ink p-6 text-left text-paper">
          <p className="text-[11px] tracking-[0.16em] uppercase text-emerald">After Nine · 18+ preview</p>
          <h2 className="display mt-3 text-5xl text-paper">The hour after the table is cleared</h2>
          <p className="mt-4 text-sm leading-6 text-silver">
            A candlelit desk for the questions a neighbourhood asks when the house is quiet. Coffee-table safe.
            The survey preview stays in this browser.
          </p>
        </button>
        <button onClick={() => onGo('datanuts')} className="border border-ink bg-card p-6 text-left">
          <p className="kicker">Data Nuts · template</p>
          <h2 className="display mt-3 text-5xl">A longevity page with no private numbers</h2>
          <p className="mt-4 text-sm leading-6 text-agate">
            Sleep, HRV, VO2 Max, and a lab checklist, shown as an illustrative template. Coming to the Club and
            April&apos;s Reset and Longevity Issue.
          </p>
        </button>
      </section>

      <section className="border-b border-hairline py-10">
        <div className="frost p-6 text-paper sm:p-8">
          <p className="text-[11px] tracking-[0.16em] uppercase text-emerald">Birch Club · Unlock</p>
          <h2 className="display mt-3 text-5xl text-paper">The curiosity gate</h2>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-silver">
            A preview of the Member Key: club perks, the permit map, After Nine results, and Buy/Sell. This form
            does not collect or send an email.
          </p>
          <div className="mt-6 grid gap-6 lg:grid-cols-12">
            <div className="flex items-center justify-center border border-white/15 bg-ink/40 p-4 lg:col-span-3">
              <QrMark />
            </div>
            <form
              className="lg:col-span-9"
              onSubmit={(event) => {
                event.preventDefault()
                setGate(true)
                onMember(true)
              }}
            >
              <p className="text-xs tracking-[0.12em] uppercase text-silver">Preview form only</p>
              <p className="mt-2 text-sm leading-6 text-paper/90">
                No name, no email, and no payment. The button opens a local preview of the Member Key.
              </p>
              <button className="mt-5 border border-emerald bg-emerald px-4 py-3 text-xs tracking-[0.14em] uppercase text-ink">
                {gate || member ? 'Member Key preview is open' : 'Preview the Member Key'}
              </button>
              {gate || member ? (
                <ul className="mt-5 grid gap-2 text-sm text-paper sm:grid-cols-2">
                  <li className="border-t border-white/10 pt-2">Member Key perks, preview list only.</li>
                  <li className="border-t border-white/10 pt-2">Permit map, public filings, no household names.</li>
                  <li className="border-t border-white/10 pt-2">After Nine results, held for the Month 2 issue.</li>
                  <li className="border-t border-white/10 pt-2">Buy/Sell desk, sample listings in this prototype.</li>
                </ul>
              ) : null}
            </form>
          </div>
        </div>
      </section>

      <section className="grid gap-8 border-b border-hairline py-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Plate scene="tea" className="aspect-[4/3]" label="Public record" />
        </div>
        <div className="lg:col-span-7">
          <p className="kicker">Public-Record Tea</p>
          <h2 className="display mt-2 text-5xl">What the city already filed</h2>
          <p className="serif mt-5 text-[16px] leading-7 text-ink/80">
            This desk reads City of Toronto building permits, Committee of Adjustment notices, and development
            filings. The source is the public catalogue at open.toronto.ca. The paper prints the filing type and
            the neighbourhood. It does not print homeowner names.
          </p>
          <ul className="mt-6 space-y-3 text-sm leading-6 text-ink/80">
            <li className="hairline bg-card px-4 py-3">Building permits: alterations, additions, and new work, described by type.</li>
            <li className="hairline bg-card px-4 py-3">Committee of Adjustment: variances and consents, described by hearing kind.</li>
            <li className="hairline bg-card px-4 py-3">Development filings: public notices, described without a private household.</li>
          </ul>
          <div className="mt-4">
            <Tag>Sample Preview</Tag>
          </div>
        </div>
      </section>

      <section className="py-10">
        <p className="kicker">House Display</p>
        <h2 className="display mt-2 text-4xl">Three doors, clearly marked</h2>
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          <HouseCard
            name="Calm Joints"
            href="https://calmjoints.org"
            note="In-home joint care. Editorial display for the At Your Door room."
          />
          <HouseCard
            name="Scale Health"
            href="https://scalehealth.ca"
            note="Member wellness desk. Display only. No outcome claim on this page."
          />
          <button onClick={onSponsor} className="hairline bg-card p-6 text-left">
            <p className="kicker">Request only</p>
            <h3 className="display mt-3 text-4xl">Birch Reserve</h3>
            <p className="mt-3 text-sm leading-6 text-agate">
              Sponsor and partner inquiries route through birchreserve.net. This card opens the request drawer.
            </p>
          </button>
        </div>
      </section>
    </div>
  )
}

function HouseCard({ name, href, note }: { name: string; href: string; note: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="hairline bg-card p-6">
      <p className="kicker">House Display</p>
      <h3 className="display mt-3 text-4xl">{name}</h3>
      <p className="mt-3 text-sm leading-6 text-agate">{note}</p>
      <p className="mt-4 text-xs tracking-[0.14em] uppercase text-shark">{href.replace('https://', '')}</p>
    </a>
  )
}

function QrMark() {
  const cells = [
    '111111101001111111',
    '100000101101000001',
    '101110100101011101',
    '101110101001011101',
    '101110100111011101',
    '100000101001000001',
    '111111101010111111',
    '000000001100000000',
    '110101111011010110',
    '001011000110101001',
    '111111101001110101',
    '100000100111000111',
    '101110101001011010',
    '101110100110011101',
    '101110101011010001',
    '100000101001110110',
    '111111101110101011',
  ]
  return (
    <svg viewBox="0 0 18 17" className="h-28 w-28" role="img" aria-label="Preview curiosity gate mark, not a live code">
      <rect width="18" height="17" fill="#0F172A" />
      {cells.map((row, y) =>
        row.split('').map((cell, x) =>
          cell === '1' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#FAF9F6" /> : null,
        ),
      )}
    </svg>
  )
}
