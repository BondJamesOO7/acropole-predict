import type { MarketStatus } from './market'

export interface OutcomeInput {
  status: MarketStatus
  /** The side of the bet. */
  isYes: boolean
  /** Result from the contract (proposed or final). */
  yesWins: boolean
  /** What the public source says, once it is known. */
  sourceYesWins?: boolean
}

/** What happened to one side of a bet, for the person who made it. Null when there is nothing to say yet. */
export function outcomeOf({ status, isYes, yesWins, sourceYesWins }: OutcomeInput): 'won' | 'lost' | 'refunded' | 'likely-won' | 'likely-lost' | null {
  if (status === 'refund') return 'refunded'
  if (status === 'resolved') return yesWins === isYes ? 'won' : 'lost'
  if (status === 'proposed') return yesWins === isYes ? 'likely-won' : 'likely-lost'
  if (status === 'awaiting' && sourceYesWins !== undefined) return sourceYesWins === isYes ? 'likely-won' : 'likely-lost'
  return null
}
