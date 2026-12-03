import { T } from './i18n'

/**
 * Notes the project adds to specific markets, shown on their card. Keyed by "version-id" (id starts at 0).
 * They are for transparency about something a reader could otherwise find confusing.
 */
export const MARKET_NOTES: Record<string, string> = {
  // v1 #5: HYPE on Nov 28 against Nov 27.
  '1-4': T(
    'Note: this result was recorded as NO, but CoinGecko shows YES (HYPE went from $62.23 to $63.51). The first contract (v1) cannot correct a result. The only bet was 1 USDC on NO, so nobody lost money. The newer contract (v2) has a 2 hour dispute window to prevent this.',
  ),
}
