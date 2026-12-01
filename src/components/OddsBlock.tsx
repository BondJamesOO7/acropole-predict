import { motion } from 'framer-motion'
import { formatUsdc } from '@/onchain-money'
import { useT } from '@/lib/i18n'

interface OddsBlockProps {
  totalYes: bigint
  totalNo: bigint
}

/** Big YES/NO odds, a thick animated split bar, and the pool breakdown. */
export function OddsBlock({ totalYes, totalNo }: OddsBlockProps) {
  const t = useT()
  const pool = totalYes + totalNo
  const hasBets = pool > 0n
  const yes = hasBets ? Number((totalYes * 10000n) / pool) / 100 : 50
  const no = 100 - yes

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--success)' }}>
            {t('YES')}
          </div>
          <div className="display text-4xl font-bold leading-none tabular-nums" style={{ color: 'var(--success)' }}>
            {hasBets ? `${Math.round(yes)}%` : '-'}
          </div>
        </div>
        <div className="text-end">
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--danger)' }}>
            {t('NO')}
          </div>
          <div className="display text-4xl font-bold leading-none tabular-nums" style={{ color: 'var(--danger)' }}>
            {hasBets ? `${Math.round(no)}%` : '-'}
          </div>
        </div>
      </div>

      <div
        className="relative mt-3 h-4 overflow-hidden rounded-full"
        style={{ background: hasBets ? 'var(--danger)' : 'var(--surface-strong)' }}
        role="img"
        aria-label={hasBets ? t('YES {yes} percent, NO {no} percent', { yes: Math.round(yes), no: Math.round(no) }) : t('No bets yet')}
      >
        {hasBets && (
          <motion.div
            className="absolute inset-0 origin-left"
            style={{ background: 'var(--success)' }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: yes / 100 }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
          />
        )}
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
        <div>
          <dt style={{ color: 'var(--subtle)' }}>{t('YES pool')}</dt>
          <dd className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            {formatUsdc(totalYes)}
          </dd>
        </div>
        <div className="text-center">
          <dt style={{ color: 'var(--subtle)' }}>{t('Total pool')}</dt>
          <dd className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            {formatUsdc(pool)}
          </dd>
        </div>
        <div className="text-end">
          <dt style={{ color: 'var(--subtle)' }}>{t('NO pool')}</dt>
          <dd className="mt-0.5 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            {formatUsdc(totalNo)}
          </dd>
        </div>
      </dl>
    </div>
  )
}
