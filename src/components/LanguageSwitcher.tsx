import { useEffect, useRef, useState } from 'react'
import { Check, Globe } from 'lucide-react'
import { LANGUAGES, LANGUAGE_GROUPS, useI18n } from '@/lib/i18n'

export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0]

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('Language')}
        title={t('Language')}
        className="glass flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
        style={{ color: 'var(--ink)' }}
      >
        <Globe className="size-4" />
        {current.short}
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={t('Language')}
          className="absolute end-0 z-40 mt-2 max-h-96 w-52 overflow-y-auto rounded-2xl p-1"
          style={{ background: 'var(--sheet-bg)', border: '1px solid var(--border-strong)', boxShadow: '0 12px 32px rgba(0,0,0,0.25)' }}
        >
          {LANGUAGE_GROUPS.map((group) => (
            <li key={group.id} role="presentation">
              <p
                className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em]"
                style={{ color: 'var(--subtle)' }}
              >
                {t(group.title)}
              </p>
              <ul role="presentation">
                {LANGUAGES.filter((l) => l.group === group.id).map((l) => (
                  <li key={l.code} role="option" aria-selected={l.code === lang}>
                    <button
                      onClick={() => {
                        setLang(l.code)
                        setOpen(false)
                      }}
                      className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-sm transition-colors hover:bg-[var(--hover)]"
                      style={{ color: 'var(--ink)' }}
                    >
                      {l.label}
                      {l.code === lang && <Check className="size-4" style={{ color: 'var(--accent)' }} />}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
