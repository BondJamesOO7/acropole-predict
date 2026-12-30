import { useState } from 'react'
import { ArrowRight, Moon, Sun } from 'lucide-react'
import { motion } from 'framer-motion'
import { AppLogo } from './AppLogo'
import { TestnetNotice } from './TestnetNotice'
import { TrustStrip } from './TrustStrip'
import { LanguageSwitcher } from './LanguageSwitcher'
import { MobileAppModal } from './MobileAppModal'
import { useTheme } from '../lib/theme'
import { useI18n } from '../lib/i18n'

interface WelcomeScreenProps {
  onEnter: () => void
}

export function WelcomeScreen({ onEnter }: WelcomeScreenProps) {
  const { t } = useI18n()
  const { theme, toggle: toggleTheme } = useTheme()
  const [entering, setEntering] = useState(false)

  const handleStart = () => {
    if (entering) return
    setEntering(true)
    setTimeout(() => {
      onEnter()
    }, 1250)
  }

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-none flex-col justify-between px-4 py-3 sm:px-8 lg:px-12 sm:py-4">
      {entering && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center backdrop-blur-xl transition-opacity duration-300"
          style={{ background: 'color-mix(in srgb, var(--bg) 90%, transparent)' }}
        >
          <div className="relative flex items-center justify-center">
            <span
              className="absolute size-44 animate-ping rounded-full opacity-20"
              style={{ background: 'var(--accent)' }}
            />
            <AppLogo className="relative z-10 size-32 animate-pulse drop-shadow-2xl" />
          </div>

          <p
            className="display mt-6 text-xl font-extrabold uppercase tracking-[0.24em]"
            style={{ color: 'var(--ink)' }}
          >
            Acropole
          </p>
          <p className="mt-2 text-xs font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--accent)' }}>
            {t('Syncing live USDC pools on Arc...')}
          </p>

          <div
            className="mt-5 h-2 w-64 overflow-hidden rounded-full"
            style={{ background: 'var(--surface-strong)' }}
          >
            <div
              className="h-full rounded-full"
              style={{
                background: 'var(--accent)',
                animation: 'acropoleLaunchBar 1.2s cubic-bezier(0.22, 1, 0.36, 1) forwards',
              }}
            />
          </div>

          <style>{`
            @keyframes acropoleLaunchBar {
              0% { width: 0%; }
              100% { width: 100%; }
            }
          `}</style>
        </div>
      )}

      <header className="relative z-30 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? t('Switch to light theme') : t('Switch to dark theme')}
          title={theme === 'dark' ? t('Light theme') : t('Dark theme')}
          className="glass flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink)' }}
        >
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </button>
        <LanguageSwitcher />
      </header>

      <motion.main
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: entering ? 0 : 1, y: 0, scale: entering ? 0.97 : 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="my-auto flex w-full flex-col items-center py-1 text-center"
      >
        <AppLogo className="mb-1 size-24 drop-shadow-md sm:size-28" />

        <div className="grid w-full grid-cols-1 items-center gap-4 lg:grid-cols-[auto_1fr_auto] lg:gap-8">
          <div className="order-2 flex justify-center lg:order-1 lg:justify-start">
            <MobileAppModal platform="android" variant="showcase" />
          </div>

          <div className="order-1 flex flex-col items-center text-center lg:order-2">
            <svg
              viewBox="0 0 360 28"
              aria-hidden="true"
              className="mb-1 w-60 opacity-80 sm:w-72"
              style={{ color: 'var(--accent)' }}
            >
              <polygon points="180,3 352,21 8,21" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <line x1="4" y1="25" x2="356" y2="25" stroke="currentColor" strokeWidth="2" />
            </svg>

            <h1
              className="display select-none text-5xl font-extrabold uppercase tracking-[0.14em] sm:text-7xl"
              style={{
                color: 'var(--ink)',
                textShadow: '0 1px 0 rgba(255,255,255,0.32), 0 4px 14px rgba(0,0,0,0.2)',
              }}
            >
              Acropole
            </h1>

            <div className="mt-2 flex w-60 items-center justify-between px-2 opacity-65 sm:w-72" style={{ color: 'var(--accent)' }}>
              {Array.from({ length: 7 }).map((_, i) => (
                <span key={i} className="h-2.5 w-1.5 rounded-t-sm bg-current" />
              ))}
            </div>
            <div className="h-[2px] w-64 opacity-75 sm:w-80" style={{ background: 'var(--accent)' }} />

            <p className="mt-3.5 max-w-xl text-sm leading-relaxed sm:text-lg" style={{ color: 'var(--muted)' }}>
              {t("Bet USDC on YES or NO. Winners share the losing side's pool.")}
            </p>
          </div>

          <div className="order-3 flex justify-center lg:justify-end">
            <MobileAppModal platform="ios" variant="showcase" />
          </div>
        </div>

        <div className="relative z-20 mt-4 w-full text-left">
          <TestnetNotice compact />
          <div className="mt-3">
            <TrustStrip />
          </div>
        </div>

        <button
          type="button"
          onClick={handleStart}
          disabled={entering}
          className="btn-primary group relative z-30 mt-5 inline-flex min-h-16 items-center gap-3.5 rounded-full px-16 text-lg font-extrabold uppercase tracking-[0.22em] shadow-xl transition-all hover:scale-[1.03] active:scale-[0.98] disabled:opacity-70"
        >
          <span>{t('Enter')}</span>
          <ArrowRight className="size-6 transition-transform group-hover:translate-x-1.5" />
        </button>
      </motion.main>

      <footer className="pt-2 text-center text-xs" style={{ color: 'var(--subtle)' }}>
        Non-custodial USDC prediction markets enforced by code · Arc Network
      </footer>
    </div>
  )
}
