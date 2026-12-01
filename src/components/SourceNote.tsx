import { Info } from 'lucide-react'
import { useT } from '@/lib/i18n'

/** Shows which data source settles a market. */
export function SourceNote({ kind = 'coingecko' }: { kind?: 'coingecko' | 'defillama' }) {
  const t = useT()
  return (
    <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug" style={{ color: 'var(--subtle)' }}>
      <Info className="mt-0.5 size-3.5 shrink-0" />
      {kind === 'coingecko'
        ? t('Result source: CoinGecko. If CoinGecko is down, CoinMarketCap is used.')
        : t('Result source: DefiLlama data for the Arc chain.')}
    </p>
  )
}
