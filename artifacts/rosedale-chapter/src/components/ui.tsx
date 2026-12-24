import type { ReactNode } from 'react'

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>
}

export function SectionHead({
  kicker,
  title,
  dek,
}: {
  kicker: string
  title: string
  dek: string
}) {
  return (
    <header className="mb-10 max-w-3xl">
      <p className="kicker mb-4">{kicker}</p>
      <h1 className="display text-[52px] sm:text-[76px] md:text-[92px]">{title}</h1>
      <p className="serif mt-5 max-w-2xl text-[16px] leading-7 text-ink/80">{dek}</p>
    </header>
  )
}

export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/20" role="dialog" aria-modal="true" aria-label={title}>
      <button className="h-full flex-1 cursor-default" aria-label="Close drawer" onClick={onClose} />
      <aside className="flex h-full w-full max-w-md flex-col border-l border-hairline bg-paper">
        <div className="flex items-center justify-between border-b border-hairline px-6 py-5">
          <p className="kicker">{title}</p>
          <button className="kicker text-ink" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </aside>
    </div>
  )
}
