/** Why an admin hides or flags a market. */
export const HIDE_REASONS = ['duplicate', 'wrong-result', 'earlier-rule', 'imprecise-reference', 'other'] as const
export type HideReason = (typeof HIDE_REASONS)[number]

export function isHideReason(value: unknown): value is HideReason {
  return typeof value === 'string' && (HIDE_REASONS as readonly string[]).includes(value)
}

/**
 * The text the admin signs to hide, flag or show a market. It names the action, the market and the reason and carries a
 * time, so a signature cannot be reused for anything else.
 */
export function hideMessage(action: 'hide' | 'unhide', uid: string, issued: number, reason?: HideReason): string {
  const reasonLine = action === 'hide' && reason ? `\nReason: ${reason}` : ''
  return `Acropole Predict admin\nAction: ${action}\nMarket: ${uid}${reasonLine}\nIssued: ${issued}`
}

/** The text signed to hide several markets for the same reason with one signature. */
export function hideManyMessage(uids: readonly string[], issued: number, reason: HideReason): string {
  return `Acropole Predict admin\nAction: hide-many\nMarkets: ${uids.join(',')}\nReason: ${reason}\nIssued: ${issued}`
}
