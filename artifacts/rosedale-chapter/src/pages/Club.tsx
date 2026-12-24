import { useMemo, useState } from 'react'
import { overheard, polls, threeQuestions } from '../data'
import { Plate } from '../components/Plates'
import { SectionHead, Tag } from '../components/ui'

type Persona = 'men' | 'women' | 'north' | 'south'

export function Club({
  member,
  onMember,
  onSponsor,
}: {
  member: boolean
  onMember: (value: boolean) => void
  onSponsor: () => void
}) {
  const [persona, setPersona] = useState<Persona>('north')
  const [votes, setVotes] = useState<Record<string, 'a' | 'b'>>({})
  const [tip, setTip] = useState('')
  const [tipQueued, setTipQueued] = useState(false)

  return (
    <div className="page-enter">
      <SectionHead
        kicker="The Club · Viral society layer"
        title="Taste, overheard, and the door"
        dek="Polls you can vote in. Blind items with no identifiable person. A member preview with no password."
      />

      <section className="border-b border-hairline pb-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="kicker">The Split</p>
            <h2 className="display mt-2 text-5xl">Live taste polls</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['men', 'Men'],
                ['women', 'Women'],
                ['north', 'North Rosedale'],
                ['south', 'South Rosedale'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setPersona(id)}
                className={`border px-3 py-2 text-xs tracking-[0.12em] uppercase ${
                  persona === id ? 'border-ink bg-ink text-paper' : 'border-hairline bg-card text-agate'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {polls.map((poll) => (
            <PollCard
              key={poll.id}
              poll={poll}
              persona={persona}
              choice={votes[poll.id]}
              onVote={(choice) => setVotes((current) => ({ ...current, [poll.id]: choice }))}
            />
          ))}
        </div>
      </section>

      <section className="grid gap-6 border-b border-hairline py-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <p className="kicker">Overheard on the Ravine</p>
          <h2 className="display mt-2 text-5xl">Blind items</h2>
          <div className="mt-6 space-y-3">
            {overheard.map((item) => (
              <article key={item.item} className="hairline bg-card p-5">
                <Tag>{item.tag}</Tag>
                <p className="serif mt-3 text-[16px] leading-7">{item.item}</p>
              </article>
            ))}
          </div>
        </div>
        <form
          className="hairline bg-card p-6 lg:col-span-5"
          onSubmit={(event) => {
            event.preventDefault()
            if (!tip.trim()) return
            setTipQueued(true)
            setTip('')
          }}
        >
          <p className="kicker">Anonymous Tip Box</p>
          <h2 className="display mt-2 text-4xl">Send a note</h2>
          <p className="mt-3 text-sm leading-6 text-agate">
            Demo only. Nothing leaves this browser. A real tip would wait for human and AI moderation.
          </p>
          <textarea
            value={tip}
            onChange={(event) => setTip(event.target.value)}
            rows={5}
            className="mt-4 w-full border border-hairline bg-paper px-3 py-3"
            placeholder="No names. No addresses."
          />
          <button className="mt-4 w-full border border-ink bg-ink px-4 py-3 text-xs tracking-[0.14em] uppercase text-paper">
            Queue tip
          </button>
          {tipQueued ? (
            <p className="mt-4 text-sm">Queued for human/AI moderation before review.</p>
          ) : null}
        </form>
      </section>

      <section className="grid gap-6 border-b border-hairline py-10 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Plate scene="club" className="aspect-[4/3]" />
        </div>
        <div className="lg:col-span-7">
          <p className="kicker">Three Questions, No PR</p>
          <h2 className="display mt-2 text-5xl">A card for a sharp interview</h2>
          <ol className="mt-6 space-y-4">
            {threeQuestions.map((question, index) => (
              <li key={question} className="hairline bg-card p-5">
                <p className="kicker">Question 0{index + 1}</p>
                <p className="serif mt-2 text-[18px] leading-7">{question}</p>
                <p className="mt-3 text-sm text-agate">Answer held for the printed interview. Sample Preview.</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="grid gap-4 py-10 lg:grid-cols-2">
        <article className="hairline bg-card p-6">
          <p className="kicker">Friends of the Chapter</p>
          <h2 className="display mt-2 text-4xl">Display wall</h2>
          <div className="mt-5 grid grid-cols-2 gap-3">
            {['Household circle', 'Block steward', 'Ravine walker', 'Morning desk'].map((name) => (
              <div key={name} className="border border-hairline px-3 py-4">
                <p className="display text-2xl">{name}</p>
                <p className="mt-2 text-xs text-agate">Concept Slot</p>
              </div>
            ))}
          </div>
        </article>
        <article className="hairline bg-card p-6">
          <p className="kicker">Gated Member Club Preview</p>
          <h2 className="display mt-2 text-4xl">{member ? 'Member view' : 'Public view'}</h2>
          <p className="mt-4 text-sm leading-6 text-ink/80">
            {member
              ? 'Preview of the upcoming WhatsApp Inner Circle and Member-Only Scale Health perks. No password is collected.'
              : 'The inner rooms stay closed in public view. Use the preview button. There is no password field.'}
          </p>
          <button
            onClick={() => onMember(!member)}
            className="mt-6 border border-ink bg-ink px-4 py-3 text-xs tracking-[0.14em] uppercase text-paper"
          >
            {member ? 'Return to public view' : 'Preview member state'}
          </button>
          {member ? (
            <ul className="mt-5 space-y-2 text-sm">
              <li className="border-t border-hairline pt-2">WhatsApp Inner Circle: coming, invite only.</li>
              <li className="border-t border-hairline pt-2">Member-Only Scale Health perks: preview list, no claim of a live benefit.</li>
            </ul>
          ) : null}
          <button onClick={onSponsor} className="mt-6 text-xs tracking-[0.14em] uppercase text-shark">
            Sponsor door
          </button>
        </article>
      </section>
    </div>
  )
}

function PollCard({
  poll,
  persona,
  choice,
  onVote,
}: {
  poll: (typeof polls)[number]
  persona: Persona
  choice?: 'a' | 'b'
  onVote: (choice: 'a' | 'b') => void
}) {
  const [aBase, bBase] = poll.baseline[persona]
  const totals = useMemo(() => {
    const a = aBase + (choice === 'a' ? 1 : 0)
    const b = bBase + (choice === 'b' ? 1 : 0)
    const sum = a + b
    return { a, b, aPct: Math.round((a / sum) * 100), bPct: Math.round((b / sum) * 100) }
  }, [aBase, bBase, choice])

  return (
    <article className="hairline bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="kicker">The Split</p>
        <Tag>Sample Baseline Votes</Tag>
      </div>
      <h3 className="serif mt-4 text-[18px] leading-7">{poll.question}</h3>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          onClick={() => onVote('a')}
          className={`border px-3 py-3 text-left text-sm ${choice === 'a' ? 'border-emerald' : 'border-hairline'}`}
        >
          {poll.a}
        </button>
        <button
          onClick={() => onVote('b')}
          className={`border px-3 py-3 text-left text-sm ${choice === 'b' ? 'border-shark' : 'border-hairline'}`}
        >
          {poll.b}
        </button>
      </div>
      {choice ? (
        <div className="mt-5 space-y-3">
          <Bar label={poll.a} pct={totals.aPct} color="#00B863" />
          <Bar label={poll.b} pct={totals.bPct} color="#0091DA" />
          <p className="text-xs text-agate">
            Sample baseline for this persona, plus your preview vote. Not a census.
          </p>
        </div>
      ) : (
        <p className="mt-4 text-xs text-agate">Vote to reveal the split.</p>
      )}
    </article>
  )
}

function Bar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-agate">
        <span>{label}</span>
        <span>{pct}%</span>
      </div>
      <div className="h-2 bg-hairline">
        <div className="h-2 transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  )
}
