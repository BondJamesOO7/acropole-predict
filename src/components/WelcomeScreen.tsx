import { ArrowRight } from 'lucide-react'
import { AppLogo } from './AppLogo'
import { TrustStrip } from './TrustStrip'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeToggle } from './ThemeToggle'
import { useI18n } from '../lib/i18n'

interface WelcomeScreenProps {
  onEnter: () => void
}

export function WelcomeScreen({ onEnter }: WelcomeScreenProps) {
  const { t } = useI18n()

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between px-4 py-8">
      <div className="flex items-center justify-end gap-2">
        <ThemeToggle />
        <LanguageSwitcher />
      </div>

      <main className="my-auto flex flex-col items-center py-8 text-center">
        <div className="mb-4 flex flex-col items-center">
          <AppLogo className="mb-4 drop-shadow-md" style={{ width: 96, height: 96 }} />

          {/* Pedimento arquitetônico sutil de uma Acrópole */}
          <svg
            viewBox="0 0 360 28"
            aria-hidden="true"
            className="mb-1 w-64 sm:w-80 opacity-75"
            style={{ color: 'var(--accent)' }}
          >
            <polygon
              points="180,3 352,21 8,21"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <line x1="4" y1="25" x2="356" y2="25" stroke="currentColor" strokeWidth="2" />
          </svg>

          <h1
            className="display select-none text-5xl font-extrabold uppercase tracking-[0.14em] sm:text-7xl"
            style={{
              color: 'var(--ink)',
              textShadow:
                '0 1px 0 rgba(255,255,255,0.35), 0 3px 10px rgba(0,0,0,0.18)',
            }}
          >
            Acropole
          </h1>

          {/* Base / colunata estilizada */}
          <div className="mt-2 flex w-64 items-center justify-between px-2 sm:w-80 opacity-60" style={{ color: 'var(--accent)' }}>
            {Array.from({ length: 7 }).map((_, i) => (
              <span key={i} className="h-2.5 w-1.5 rounded-t-sm bg-current" />
            ))}
          </div>
          <div className="h-[2px] w-72 sm:w-96 opacity-70" style={{ background: 'var(--accent)' }} />
        </div>

        <p className="mt-4 max-w-xl text-base leading-relaxed sm:text-lg" style={{ color: 'var(--muted)' }}>
          {t('Bet USDC on YES or NO. Winners share the losing side\'s pool.')}
        </p>

        <div className="mt-8 w-full text-left">
          <TrustStrip />
        </div>

        <button
          type="button"
          onClick={onEnter}
          className="btn-primary group mt-8 inline-flex min-h-14 items-center gap-3 rounded-full px-10 text-base font-bold uppercase tracking-[0.16em] shadow-lg transition-all hover:scale-[1.02] active:scale-[0.98]"
        >
          <span>{t('Enter')}</span>
          <ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
        </button>
      </main>

      <footer className="text-center text-xs" style={{ color: 'var(--subtle)' }}>
        Non-custodial USDC prediction markets · Arc Network
      </footer>
    </div>
  )
}
