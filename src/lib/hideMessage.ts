/** The text the admin signs to hide or show a market. It names the action and the market and carries a time. */
export function hideMessage(action: 'hide' | 'unhide', uid: string, issued: number): string {
  return `Acropole Predict admin\nAction: ${action}\nMarket: ${uid}\nIssued: ${issued}`
}
