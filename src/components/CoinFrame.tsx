import type { ReactNode } from 'react'
import { COIN_FRAMES } from '@/lib/coinFrames'
import type { AssetId } from '@/lib/assets'

const RING_MASK = 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)'

/**
 * Draws the coin's colour as a 2px ring around a tile, without covering the tile: orange for Bitcoin, blue for Ethereum,
 * light green for Hyperliquid, green to magenta for Solana. Other assets get no ring.
 */
export function CoinFrame({ asset, children }: { asset: AssetId | null; children: ReactNode }) {
  const frame = asset ? COIN_FRAMES[asset] : undefined
  if (!frame) return <>{children}</>
  return (
    <div className="relative h-full">
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-3xl"
        style={{ padding: 2, background: frame, WebkitMask: RING_MASK, WebkitMaskComposite: 'xor', mask: RING_MASK, maskComposite: 'exclude' }}
      />
    </div>
  )
}
