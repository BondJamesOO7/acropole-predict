import { ExternalLink } from 'lucide-react'
import { useArcStats, usePrices } from '@/hooks/useMarketData'
import { useT } from '@/lib/i18n'
import { COINGECKO_URL, DEFILLAMA_ARC_URL, formatCompactUsd, formatUsdPrice } from '@/lib/marketData'

/** Live reference data shown to everyone, so people can check the numbers a market depends on. */
export function MarketDataStrip() {
  const t = useT()
  const prices = usePrices()
  const arc = useArcStats()

  return (
    <section className="glass mb-4 rounded-3xl p-4 sm:p-5" aria-label={t('Live market data')}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="display text-base font-semibold">{t('Live market data')}</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold" style={{ color: 'var(--ink-2)' }}>
          <a href={COINGECKO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
            CoinGecko <ExternalLink className="size-3" />
          </a>
          <a href={DEFILLAMA_ARC_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
            DefiLlama <ExternalLink className="size-3" />
          </a>
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {prices.data?.map((row) => (
          <div key={row.symbol} className="glass-inner rounded-2xl px-3 py-2.5">
            <dt className="text-xs font-semibold" style={{ color: 'var(--subtle)' }}>
              {row.symbol === 'PAXG' ? `PAXG (${t('Gold')})` : row.symbol}
            </dt>
            <dd className="mt-0.5 text-sm font-bold tabular-nums">{formatUsdPrice(row.usd)}</dd>
            {row.change24h !== null && (
              <dd className="text-[11px] font-semibold tabular-nums" style={{ color: row.change24h >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                {row.change24h >= 0 ? '+' : ''}
                {row.change24h.toFixed(2)}% 24h
              </dd>
            )}
          </div>
        ))}
        {arc.data && (
          <>
            <div className="glass-inner rounded-2xl px-3 py-2.5">
              <dt className="text-xs font-semibold" style={{ color: 'var(--subtle)' }}>
                {t('Arc TVL')}
              </dt>
              <dd className="mt-0.5 text-sm font-bold tabular-nums">{formatCompactUsd(arc.data.tvl)}</dd>
            </div>
            <div className="glass-inner rounded-2xl px-3 py-2.5">
              <dt className="text-xs font-semibold" style={{ color: 'var(--subtle)' }}>
                {t('Arc stablecoins')}
              </dt>
              <dd className="mt-0.5 text-sm font-bold tabular-nums">{formatCompactUsd(arc.data.stablecoins)}</dd>
            </div>
          </>
        )}
      </dl>

      {(prices.isLoading || arc.isLoading) && (
        <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Loading data...')}
        </p>
      )}
      {prices.isError && arc.isError && (
        <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Market data is unavailable right now.')}
        </p>
      )}
    </section>
  )
}
