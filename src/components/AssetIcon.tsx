import { TokenBTC, TokenETH, TokenHYPE, TokenPAXG, TokenSOL } from '@web3icons/react'
import type { AssetId } from '@/lib/assets'

/** Coin logo for an asset tab. ONDO has no logo in the icon set, so it gets a simple lettered badge. */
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
      return (
        <span
          aria-hidden="true"
          className="inline-flex items-center justify-center rounded-full text-[10px] font-bold"
          style={{ width: size, height: size, background: '#1f2a44', color: '#ffffff' }}
        >
          O
        </span>
      )
  }
}
