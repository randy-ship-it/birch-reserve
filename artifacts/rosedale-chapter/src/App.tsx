import { useEffect, useState } from 'react'
import { masthead } from './config'
import { sections, type SectionId } from './data'
import { Drawer } from './components/ui'
import { Club } from './pages/Club'
import { Edition } from './pages/Edition'
import { Door, Escapes, Exchange, Fitness, Recovery, Reserve, Trusted } from './pages/Rooms'
import { Safety } from './pages/Safety'

function readHash(): SectionId {
  const raw = window.location.hash.replace('#', '')
  return sections.some((section) => section.id === raw) ? (raw as SectionId) : 'edition'
}

export default function App() {
  const [section, setSection] = useState<SectionId>(() =>
    typeof window === 'undefined' ? 'edition' : readHash(),
  )
  const [menu, setMenu] = useState(false)
  const [sponsor, setSponsor] = useState(false)
  const [nda, setNda] = useState(false)
  const [member, setMember] = useState(false)
  const [points, setPoints] = useState(12)

  useEffect(() => {
    const onHash = () => setSection(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  function go(id: SectionId) {
    window.location.hash = id
    setSection(id)
    setMenu(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-hairline bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button onClick={() => go('edition')} className="text-left">
            <p className="display text-[28px] leading-none tracking-[0.08em]">{masthead.mark}</p>
            <p className="kicker mt-1">
              {masthead.chapter} · {masthead.issue}
            </p>
          </button>
          <div className="hidden items-center gap-3 lg:flex">
            <span className="live-dot" aria-hidden="true" />
            <span className="kicker">Rosedale pilot</span>
            {member ? <span className="kicker text-emerald">Member preview</span> : null}
            <button
              onClick={() => setSponsor(true)}
              className="border border-hairline px-3 py-2 text-[11px] tracking-[0.14em] uppercase"
            >
              Sponsor door
            </button>
          </div>
          <button
            className="border border-hairline px-3 py-2 text-[11px] tracking-[0.14em] uppercase lg:hidden"
            onClick={() => setMenu(true)}
          >
            Menu
          </button>
        </div>
        <div className="border-t border-hairline px-4 py-2 lg:hidden">
          <p className="kicker">
            {sections.find((item) => item.id === section)?.folio} · {sections.find((item) => item.id === section)?.label}
          </p>
        </div>
        <nav className="mx-auto hidden max-w-[1440px] flex-wrap gap-1 px-4 pb-3 sm:px-6 lg:flex">
          {sections.map((item) => (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              className={`shrink-0 px-3 py-2 text-[11px] tracking-[0.14em] uppercase ${
                section === item.id ? 'bg-ink text-paper' : 'text-agate'
              }`}
            >
              {item.folio} {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-12">
        {section === 'edition' ? <Edition onGo={go} onSponsor={() => setSponsor(true)} /> : null}
        {section === 'safety' ? <Safety points={points} onPoints={setPoints} /> : null}
        {section === 'fitness' ? <Fitness onSponsor={() => setSponsor(true)} /> : null}
        {section === 'recovery' ? <Recovery /> : null}
        {section === 'door' ? <Door /> : null}
        {section === 'exchange' ? <Exchange /> : null}
        {section === 'reserve' ? <Reserve onNda={() => setNda(true)} /> : null}
        {section === 'escapes' ? <Escapes /> : null}
        {section === 'trusted' ? <Trusted /> : null}
        {section === 'club' ? (
          <Club member={member} onMember={setMember} onSponsor={() => setSponsor(true)} />
        ) : null}
      </main>

      <footer className="border-t border-hairline">
        <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-10 sm:px-6 md:grid-cols-3">
          <div>
            <p className="display text-3xl">{masthead.mark}</p>
            <p className="mt-2 text-sm text-agate">{masthead.editors}</p>
          </div>
          <p className="text-sm leading-6 text-agate">{masthead.legal}</p>
          <p className="text-sm leading-6 text-agate">
            Prototype for {masthead.month}. Illustrative slots are marked Sample Preview, Concept Slot, or Demo Data.
          </p>
        </div>
      </footer>

      {menu ? (
        <div className="fixed inset-0 z-50 bg-paper lg:hidden">
          <div className="flex items-center justify-between border-b border-hairline px-4 py-4">
            <p className="display text-3xl">{masthead.mark}</p>
            <button className="kicker" onClick={() => setMenu(false)}>
              Close
            </button>
          </div>
          <div className="px-4 py-4">
            {sections.map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                className="flex w-full items-baseline justify-between border-b border-hairline py-4 text-left"
              >
                <span className="display text-4xl">{item.label}</span>
                <span className="kicker">{item.folio}</span>
              </button>
            ))}
            <button
              onClick={() => {
                setMenu(false)
                setSponsor(true)
              }}
              className="mt-6 w-full border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase"
            >
              Sponsor door
            </button>
          </div>
        </div>
      ) : null}

      <Drawer open={sponsor} title="Request-only sponsor door" onClose={() => setSponsor(false)}>
        <h2 className="display text-4xl">Birch Reserve</h2>
        <p className="mt-4 text-sm leading-6">
          Sponsor and partner inquiries are routed through birchreserve.net. This prototype does not publish a
          rate card and does not take payment.
        </p>
        <a
          href="https://birchreserve.net"
          target="_blank"
          rel="noreferrer"
          className="mt-6 inline-block border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase"
        >
          Open birchreserve.net
        </a>
      </Drawer>

      <Drawer open={nda} title="Request-only NDA / callback" onClose={() => setNda(false)}>
        <h2 className="display text-4xl">Discreet desk</h2>
        <p className="mt-4 text-sm leading-6">
          Off-market and reserve inquiries stay request only. The desk routes through birchreserve.net. No
          owner name, phone, or asking figure is shown in this preview.
        </p>
        <div className="mt-4">
          <span className="tag">Sample Brief · Illustrative Format</span>
        </div>
        <a
          href="https://birchreserve.net"
          target="_blank"
          rel="noreferrer"
          className="mt-6 inline-block border border-ink px-4 py-3 text-xs tracking-[0.14em] uppercase"
        >
          Request via birchreserve.net
        </a>
      </Drawer>
    </div>
  )
}
