import type { AssetId } from './assets'

/** The four coins of the crypto field, in the order they are listed. */
export const CRYPTO_COINS = ['bitcoin', 'ethereum', 'hyperliquid', 'solana'] as const

/** Frame colour of each coin: orange Bitcoin, blue Ethereum, light green Hyperliquid, green to magenta Solana. */
export const COIN_FRAMES: Partial<Record<AssetId, string>> = {
  bitcoin: '#f7931a',
  ethereum: '#627eea',
  hyperliquid: '#97fce4',
  solana: 'linear-gradient(135deg, #14f195 0%, #dc1fff 100%)',
}

/** Frame of the Arc Ecosystem markets: slate grey at the top left to sky blue at the bottom right. */
export const ARC_FRAME = 'linear-gradient(135deg, #64748B 0%, #38BDF8 100%)'

/** The ticker the daily batch uses for each coin. */
export const COIN_SYMBOL: Record<(typeof CRYPTO_COINS)[number], string> = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  hyperliquid: 'HYPE',
  solana: 'SOL',
}
