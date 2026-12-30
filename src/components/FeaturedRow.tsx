import { Flame, Timer } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { assetOf } from '@/lib/assets'
import { formatCountdown, getStatus, parseQuestion, resultTimeOf, yesPercent, type MarketView } from '@/lib/market'
import { displayTitle } from '@/lib/questionText'
import { formatUsdc } from '@/onchain-money'
import { AssetIcon } from './AssetIcon'
import { BetButtons } from './BetButtons'
import { ChanceRing } from './ChanceRing'
import { CoinFrame } from './CoinFrame'
import { MarketStatus } from './MarketStatus'

/**
 * The top of the market page: the open market with the biggest pool, and the two that close next. Real data only.
 * It is left out when there are no open markets.
 */
export function FeaturedRow({
  markets,
  now,
  onOpen,
  onBet,
}: {
  markets: MarketView[]
  now: number
  onOpen: (m: MarketView) => void
  onBet: (m: MarketView, isYes: boolean) => void
}) {
  const { t, lang } = useI18n()
  const open = markets.filter((m) => getStatus(m, now) === 'open')
  if (open.length === 0) return null
  const hero = [...open].sort((a, b) => Number(b.totalYes + b.totalNo - (a.totalYes + a.totalNo)) || a.closeTime - b.closeTime)[0]
  const next = open.filter((m) => m.uid !== hero.uid).sort((a, b) => a.closeTime - b.closeTime).slice(0, 2)
  const heroMeta = parseQuestion(hero.question)
  const heroAsset = assetOf(heroMeta.title, heroMeta.description)

  return (
    <section className="mb-5 grid gap-4 lg:grid-cols-[1.6fr_1fr]" aria-label={t('Most traded')}>
      <CoinFrame asset={heroAsset} category={heroMeta.category} rounded="rounded-[2rem]">
      <article
        className="glass relative flex h-full flex-col overflow-hidden rounded-[2rem] p-5 sm:p-6"
        style={{ backgroundImage: 'radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 60%)' }}
      >
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em]" style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}>
          <Flame className="size-3.5" style={{ color: 'var(--accent)' }} /> {t('Most traded')}
        </span>
        <div className="mt-4 flex items-start gap-4">
          {heroAsset && (
            <span className="glass-inner hidden size-16 shrink-0 items-center justify-center rounded-full sm:flex" aria-hidden="true">
              <AssetIcon id={heroAsset} size={46} />
            </span>
          )}
          <button type="button" onClick={() => onOpen(hero)} className="min-w-0 flex-1 text-left">
            <h2 className="display text-balance text-xl font-semibold leading-tight sm:text-2xl" style={{ color: 'var(--ink)' }}>
              {displayTitle(heroMeta.title, resultTimeOf(hero), lang)}
            </h2>
          </button>
          <ChanceRing percent={yesPercent(hero)} size={64} />
        </div>
        <div className="mt-5 max-w-sm">
          <BetButtons onBet={(isYes) => onBet(hero, isYes)} />
        </div>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 text-xs font-semibold tabular-nums" style={{ color: 'var(--ink-2)' }}>
          <MarketStatus m={hero} now={now} />
          <span>{t('{amount} USDC pooled', { amount: formatUsdc(hero.totalYes + hero.totalNo) })}</span>
        </div>
      </article>
      </CoinFrame>

      {next.length > 0 && (
        <div className="grid gap-4">
          {next.map((m) => {
            const meta = parseQuestion(m.question)
            return (
              <article key={m.uid} className="glass flex flex-col rounded-3xl p-4">
                <span className="inline-flex w-fit items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
                  <Timer className="size-3.5" /> {t('Betting ends soon')} · {formatCountdown(Math.max(0, m.closeTime - now))}
                </span>
                <button type="button" onClick={() => onOpen(m)} className="mt-2 text-left">
                  <h3 className="line-clamp-2 text-sm font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
                    {displayTitle(meta.title, resultTimeOf(m), lang)}
                  </h3>
                </button>
                <div className="mt-3 flex items-center gap-3">
                  <ChanceRing percent={yesPercent(m)} size={38} label={false} />
                  <div className="flex-1">
                    <BetButtons size="sm" onBet={(isYes) => onBet(m, isYes)} />
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
