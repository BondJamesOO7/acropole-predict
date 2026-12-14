import type { AssetId } from './assets'

/** The four coins of the crypto field, in the order they are listed. */
export const CRYPTO_COINS = ['bitcoin', 'ethereum', 'hyperliquid', 'solana'] as const

/**
 * Frame colour of each asset, the main colour of its logo: orange Bitcoin, blue Ethereum, light green Hyperliquid, green to
 * magenta Solana, gold for PAXG, and the company colour of each Nasdaq stock (the same one its round badge uses).
 */
export const COIN_FRAMES: Partial<Record<AssetId, string>> = {
  bitcoin: '#f7931a',
  ethereum: '#627eea',
  hyperliquid: '#97fce4',
  solana: 'linear-gradient(135deg, #14f195 0%, #dc1fff 100%)',
  gold: '#e4b84d',
  ondo: '#e2e8f0',
  nvda: '#76b900',
  aapl: '#a2aaad',
  googl: '#4285f4',
  tsla: '#e31937',
  msft: '#00a4ef',
  amzn: '#ff9900',
  meta: '#0668e1',
  coin: '#1652f0',
  mstr: '#d9232e',
}

/** Thickness of the frame, in pixels. */
export const FRAME_WIDTH = 3

/** Frame of the Arc Ecosystem markets: slate grey at the top left to sky blue at the bottom right. */
export const ARC_FRAME = 'linear-gradient(135deg, #64748B 0%, #38BDF8 100%)'

/** The ticker the daily batch uses for each coin. */
export const COIN_SYMBOL: Record<(typeof CRYPTO_COINS)[number], string> = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  hyperliquid: 'HYPE',
  solana: 'SOL',
}
