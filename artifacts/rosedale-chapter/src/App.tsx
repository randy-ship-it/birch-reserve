import { useEffect, useState } from 'react'
import { masthead } from './config'
import { sections, type SectionId } from './data'
import { Drawer } from './components/ui'
import { AfterNine } from './pages/AfterNine'
import { Club } from './pages/Club'
import { DataNuts } from './pages/DataNuts'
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

  const current = sections.find((item) => item.id === section)

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-ink text-paper">
        <div className="mx-auto flex max-w-[1440px] items-center gap-5 px-4 py-3 sm:px-6">
          <button onClick={() => go('edition')} className="shrink-0 text-left">
            <p className="display text-[30px] leading-none tracking-[0.12em] text-paper">{masthead.mark}</p>
            <p className="mt-1.5 text-[10px] tracking-[0.08em] text-silver">{masthead.tagline}</p>
            <p className="mt-0.5 text-[10px] tracking-[0.08em] text-paper/80">{masthead.chapter}</p>
            <p className="mt-0.5 hidden text-[10px] tracking-[0.06em] text-silver sm:block">{masthead.issue}</p>
          </button>
          <nav
            aria-label="Chapter sections"
            className="ml-auto hidden min-w-0 flex-nowrap items-center justify-end gap-0 min-[1280px]:flex"
          >
            {sections.map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                className={`shrink-0 whitespace-nowrap px-1.5 py-2 text-[10px] tracking-[0.08em] uppercase ${
                  section === item.id ? 'text-emerald' : 'text-silver hover:text-paper'
                }`}
              >
                {item.nav}
              </button>
            ))}
          </nav>
          <button
            className="ml-auto border border-white/20 px-3 py-2 text-[11px] tracking-[0.14em] uppercase text-paper min-[1280px]:hidden"
            onClick={() => setMenu(true)}
          >
            Menu
          </button>
        </div>
        <div className="border-t border-white/10 px-4 py-2 min-[1280px]:hidden">
          <p className="text-[10px] tracking-[0.12em] uppercase text-silver">
            {current?.folio} · {current?.label}
          </p>
          <p className="mt-1 text-[10px] tracking-[0.04em] text-silver sm:hidden">{masthead.issue}</p>
        </div>
        <div className="h-[2px] bg-emerald" />
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-10">
        {section === 'edition' ? (
          <Edition onGo={go} onSponsor={() => setSponsor(true)} member={member} onMember={setMember} />
        ) : null}
        {section === 'afternine' ? <AfterNine /> : null}
        {section === 'datanuts' ? <DataNuts onGo={go} /> : null}
        {section === 'safety' ? <Safety /> : null}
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

      <footer className="border-t border-hairline bg-ink text-paper">
        <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-10 sm:px-6 md:grid-cols-3">
          <div>
            <p className="display text-3xl text-paper">{masthead.mark}</p>
            <p className="mt-2 text-sm text-silver">{masthead.tagline}</p>
            <p className="mt-1 text-sm text-silver">{masthead.editors}</p>
          </div>
          <p className="text-sm leading-6 text-silver">{masthead.legal}</p>
          <p className="text-sm leading-6 text-silver">
            Prototype for {masthead.month}. Illustrative slots are marked Sample Preview, Concept Slot, or Demo Data.
            Aerial photograph: {masthead.photoCredit}.
          </p>
        </div>
      </footer>

      {menu ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-ink text-paper min-[1280px]:hidden">
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
            <div>
              <p className="display text-3xl text-paper">{masthead.mark}</p>
              <p className="mt-1 text-[10px] tracking-[0.08em] text-silver">{masthead.tagline}</p>
            </div>
            <button className="text-[11px] tracking-[0.14em] uppercase text-silver" onClick={() => setMenu(false)}>
              Close
            </button>
          </div>
          <div className="px-4 py-4">
            {sections.map((item) => (
              <button
                key={item.id}
                onClick={() => go(item.id)}
                className="flex w-full items-baseline justify-between border-b border-white/10 py-4 text-left"
              >
                <span className="display text-4xl text-paper">{item.label}</span>
                <span className="text-[11px] tracking-[0.14em] uppercase text-silver">{item.folio}</span>
              </button>
            ))}
            <button
              onClick={() => {
                setMenu(false)
                setSponsor(true)
              }}
              className="mt-6 w-full border border-paper px-4 py-3 text-xs tracking-[0.14em] uppercase"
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
