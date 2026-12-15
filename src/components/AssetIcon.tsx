import { TokenBTC, TokenETH, TokenHYPE, TokenPAXG, TokenSOL } from '@web3icons/react'
import type { AssetId } from '@/lib/assets'
import { STOCKS } from '@/lib/stocks'

/** Coin logo for an asset tab. ONDO is not in the icon set, so its mark is drawn here. Same size as the others. */
export function AssetIcon({ id, size = 20 }: { id: AssetId; size?: number }) {
  switch (id) {
    case 'bitcoin':
      return <TokenBTC variant="branded" size={size} />
    case 'ethereum':
      return <TokenETH variant="branded" size={size} />
    case 'hyperliquid':
      return <TokenHYPE variant="branded" size={size} />
    case 'solana':
      return <TokenSOL variant="branded" size={size} />
    case 'gold':
      return <TokenPAXG variant="branded" size={size} />
    case 'ondo':
      // Dark disc with two white arcs and a dot, a monochrome "O" spiral. Drawn here, not downloaded from Ondo.
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#0B0F19" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
          <path
            d="M12 5.5C8.41 5.5 5.5 8.41 5.5 12C5.5 15.59 8.41 18.5 12 18.5C14.76 18.5 17.12 16.77 18.06 14.34"
            stroke="white"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M12 8.2C9.9 8.2 8.2 9.9 8.2 12C8.2 14.1 9.9 15.8 12 15.8C13.68 15.8 15.1 14.71 15.6 13.2"
            stroke="white"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="1.4" fill="white" />
        </svg>
      )
    default: {
      // Nasdaq stocks: a round badge with the first letter, in the company color.
      const stock = STOCKS.find((x) => x.ticker.toLowerCase() === id)
      return (
        <span aria-hidden="true" className="inline-flex items-center justify-center rounded-full font-bold" style={{ width: size, height: size, fontSize: Math.round(size * 0.44), background: stock?.color ?? '#475569', color: '#ffffff' }}>
          {(stock?.ticker ?? id).charAt(0)}
        </span>
      )
    }
  }
}
