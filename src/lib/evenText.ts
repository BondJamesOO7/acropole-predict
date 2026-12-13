import { T } from './i18n'

export const EVEN_TEXT = {
  creator: T('The creator bets on both sides so new bettors never find an empty market. Your opening liquidity comes back to you: claim it when payouts open.'),
  generic: T('You get back exactly what you staked, with no gain and no loss. Claim it when payouts open.'),
  alone: T('Nobody bet against you, so there is nothing to win. You get back exactly what you staked. Claim it when payouts open.'),
} as const
