import { circulation, masthead } from '../config'
import { chapters, expansionOrder, readerStrip, type SectionId } from '../data'
import { Plate } from '../components/Plates'
import { Tag } from '../components/ui'

export function Edition({
  onGo,
  onSponsor,
}: {
  onGo: (id: SectionId) => void
  onSponsor: () => void
}) {
  return (
    <div className="page-enter">
      <section className="grid items-end gap-8 border-b border-hairline pb-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="kicker mb-6">{masthead.place}</p>
          <h1 className="display text-[84px] sm:text-[132px] lg:text-[156px]">{masthead.mark}</h1>
          <p className="mt-4 font-display text-3xl italic text-ink sm:text-4xl">Rosedale Chapter</p>
          <p className="serif mt-6 max-w-xl text-[16px] leading-7 text-ink/80">
            A member-first neighbourhood paper for wellness, safety, and the quiet life between the ravines.
            Issue No. 01 is a February 2027 prototype. Each section is curated and strictly capped.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Tag>{masthead.editionLine}</Tag>
            <Tag>Limited run</Tag>
            <Tag>Sample Preview</Tag>
          </div>
        </div>
        <div className="lg:col-span-5">
          <Plate scene="cover" className="aspect-[4/3]" label="Cover plate" />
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
        <h2 className="display mt-2 text-4xl">Eight capped rooms</h2>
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
