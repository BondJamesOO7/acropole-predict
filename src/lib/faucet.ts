import { toast } from 'sonner'
import { FAUCET_URL } from './market'
import { tr } from './i18n'

/**
 * Opens the Circle Faucet and copies the connected wallet address first, so the user only has to paste it.
 * The faucet page is opened before the clipboard call so the browser keeps it as a user-triggered popup.
 */
export async function openFaucet(address?: string): Promise<void> {
  window.open(FAUCET_URL, '_blank', 'noopener,noreferrer')
  if (!address) return
  try {
    await navigator.clipboard.writeText(address)
    toast.success(tr('Address copied. Paste it on the faucet page and choose Arc Testnet and USDC.'))
  } catch {
    toast.error(tr('Could not copy. Select the address and copy it manually.'))
  }
}
