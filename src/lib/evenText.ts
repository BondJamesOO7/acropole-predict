import { T } from './i18n'

export const EVEN_TEXT = {
  both: T('You bet on both sides, so the two bets cancel out. You get back exactly what you staked, with no gain and no loss. Claim it when payouts open.'),
  alone: T('Nobody bet against you, so there is nothing to win. You get back exactly what you staked. Claim it when payouts open.'),
} as const
