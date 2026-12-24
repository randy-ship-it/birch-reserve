import { useMemo, useState } from 'react'
import { afterNineQuestions, postalPrefixes } from '../data'
import { SectionHead, Tag } from '../components/ui'

type Prefix = (typeof postalPrefixes)[number]
type Choice = 'a' | 'b'

export function AfterNine() {
  const [prefix, setPrefix] = useState<Prefix>('M4W')
  const [answers, setAnswers] = useState<Record<string, Choice>>({})

  const answered = Object.keys(answers).length

  const localNote = useMemo(() => {
    if (answered === 0) return 'No answers yet. Choices stay in this browser.'
    return `${answered} of 3 answered for prefix ${prefix}. Local browser state only.`
  }, [answered, prefix])

  return (
    <div className="page-enter">
      <SectionHead
        kicker="After Nine · 18+ preview"
        title="After the house goes quiet"
        dek="A candlelit desk in the manner of a late magazine page. Witty, private, and safe for the coffee table. Nothing explicit. Nothing leaves this browser."
      />

      <section className="mb-8 bg-ink p-6 text-paper sm:p-8">
        <p className="text-[11px] tracking-[0.16em] uppercase text-emerald">Editorial tease</p>
        <h2 className="display mt-3 text-5xl text-paper sm:text-6xl">The second conversation</h2>
        <p className="serif mt-5 max-w-2xl text-[16px] leading-7 text-silver">
          Issue 01 keeps the lamps low and the questions sharp. After Nine is the chapter for what people say
          once the plates are cleared: taste, timing, and the small rules a block pretends not to have. The
          live survey arrives with the Month 2 Results Issue.
        </p>
        <div className="mt-5">
          <Tag>Sample Preview</Tag>
        </div>
      </section>

      <section className="hairline bg-card p-6 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="kicker">Anonymous Rosedale and Neighbour Survey</p>
            <h2 className="display mt-2 text-4xl sm:text-5xl">Three questions, one prefix</h2>
          </div>
          <p className="max-w-sm text-xs leading-5 text-agate">
            Preview demo · Local browser state only · Live version unlocks neighbourhood splits at 25+ responses ·
            Month 2 Results Issue
          </p>
        </div>

        <p className="kicker mt-8">Postal prefix</p>
        <p className="mt-2 text-sm text-agate">Three characters only. No full postal code is asked.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {postalPrefixes.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setPrefix(item)}
              className={`border px-3 py-2 text-xs tracking-[0.14em] uppercase ${
                prefix === item ? 'border-ink bg-ink text-paper' : 'border-hairline bg-paper text-agate'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="mt-8 space-y-4">
          {afterNineQuestions.map((question, index) => (
            <article key={question.id} className="border border-hairline bg-paper p-5">
              <p className="kicker">Question 0{index + 1}</p>
              <h3 className="serif mt-3 text-[18px] leading-7">{question.prompt}</h3>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setAnswers((current) => ({ ...current, [question.id]: 'a' }))}
                  className={`border px-3 py-3 text-left text-sm ${
                    answers[question.id] === 'a' ? 'border-emerald bg-card' : 'border-hairline bg-card'
                  }`}
                >
                  {question.a}
                </button>
                <button
                  type="button"
                  onClick={() => setAnswers((current) => ({ ...current, [question.id]: 'b' }))}
                  className={`border px-3 py-3 text-left text-sm ${
                    answers[question.id] === 'b' ? 'border-shark bg-card' : 'border-hairline bg-card'
                  }`}
                >
                  {question.b}
                </button>
              </div>
            </article>
          ))}
        </div>

        <p className="mt-6 text-sm text-agate">{localNote}</p>
        <p className="mt-2 text-xs leading-5 text-agate">
          Preview demo · Local browser state only · Live version unlocks neighbourhood splits at 25+ responses ·
          Month 2 Results Issue
        </p>
      </section>
    </div>
  )
}
