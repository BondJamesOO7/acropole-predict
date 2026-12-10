import { Info } from 'lucide-react'
import { useT } from '@/lib/i18n'

/** Shows which data source settles a market. */
export function SourceNote({ kind = 'coingecko' }: { kind?: 'coingecko' | 'defillama' | 'nasdaq' | 'fred' | 'ladder' }) {
  const t = useT()
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug" style={{ color: 'var(--subtle)' }}>
      <Info className="mt-0.5 size-3.5 shrink-0" />
      {kind === 'coingecko'
        ? t('Result source: CoinGecko. If CoinGecko is down, CoinMarketCap is used.')
        : kind === 'nasdaq'
          ? t('Result source: official Nasdaq closing price (Yahoo Finance), recorded automatically.')
          : kind === 'fred'
            ? t('Result source: FRED, the Federal Reserve Bank of St. Louis, recorded automatically.')
            : kind === 'ladder'
              ? t('Result source: the average of the CoinGecko and DefiLlama prices. If they differ by more than 0.5%, no result is set and everyone is refunded after 3 days.')
              : t('Result source: DefiLlama data for the Arc chain.')}
    </p>
  )
}
