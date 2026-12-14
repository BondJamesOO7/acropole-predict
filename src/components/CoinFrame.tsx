import type { ReactNode } from 'react'
import { ARC_FRAME, COIN_FRAMES, FRAME_WIDTH } from '@/lib/coinFrames'
import type { Category } from '@/lib/market'
import type { AssetId } from '@/lib/assets'

const RING_MASK = 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)'

/**
 * Draws the asset's colour as a ring around a tile, without covering the tile: orange for Bitcoin, blue for Ethereum,
 * light green for Hyperliquid, green to magenta for Solana, and slate to sky blue for the Arc Ecosystem. Anything else gets no ring.
 */
export function CoinFrame({ asset, category, rounded = 'rounded-3xl', children }: { asset: AssetId | null; category?: Category; rounded?: string; children: ReactNode }) {
  const frame = (asset ? COIN_FRAMES[asset] : undefined) ?? (category === 'Arc Ecosystem' ? ARC_FRAME : undefined)
  if (!frame) return <>{children}</>
  return (
    <div className="relative h-full">
      {children}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${rounded}`}
        style={{ padding: FRAME_WIDTH, background: frame, WebkitMask: RING_MASK, WebkitMaskComposite: 'xor', mask: RING_MASK, maskComposite: 'exclude' }}
      />
    </div>
  )
}
