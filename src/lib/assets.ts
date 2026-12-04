/** Assets the markets can be about, used to group them in the list. Names are proper nouns, so not translated. */
export const ASSET_TABS = [
  { id: 'bitcoin', topic: 'Crypto', name: 'Bitcoin', tickers: ['BTC', 'Bitcoin'] },
  { id: 'ethereum', topic: 'Crypto', name: 'Ethereum', tickers: ['ETH', 'Ethereum'] },
  { id: 'hyperliquid', topic: 'Crypto', name: 'Hyperliquid', tickers: ['HYPE', 'Hyperliquid'] },
  { id: 'solana', topic: 'Crypto', name: 'Solana', tickers: ['SOL', 'Solana'] },
  { id: 'gold', topic: 'RWA', name: 'Gold', tickers: ['PAXG', 'Gold'] },
  { id: 'ondo', topic: 'RWA', name: 'Ondo', tickers: ['ONDO', 'Ondo'] },
  { id: 'nvda', topic: 'RWA', name: 'Nvidia', tickers: ['NVDA', 'Nvidia'] },
] as const

export type AssetId = (typeof ASSET_TABS)[number]['id']

function firstMention(text: string): AssetId | null {
  let best: { id: AssetId; index: number } | null = null
  for (const tab of ASSET_TABS) {
    for (const ticker of tab.tickers) {
      const found = new RegExp(`\\b${ticker}\\b`).exec(text)
      if (found && (best === null || found.index < best.index)) best = { id: tab.id, index: found.index }
    }
  }
  return best?.id ?? null
}

/** The asset a market is about: the one named first in the title, or else in the description. */
export function assetOf(title: string, description: string): AssetId | null {
  return firstMention(title) ?? firstMention(description)
}
