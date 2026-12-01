import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { tr } from '@/lib/i18n'
import type { Hex } from 'viem'
import { useWaitForTransactionReceipt } from 'wagmi'
import { ARC_CHAIN_ID, parseTxError } from '@/lib/market'
import { useWallet, type ContractCall } from '@/lib/wallet'

/**
 * One transaction with real wallet and receipt states. Works with a browser wallet
 * (switches to Arc Testnet first) and with a gasless passkey wallet.
 */
export function useTx(onConfirmed?: (hash: Hex | undefined) => void) {
  const wallet = useWallet()
  const [hash, setHash] = useState<Hex | undefined>()
  const [isPending, setPending] = useState(false)
  const receipt = useWaitForTransactionReceipt({ hash, chainId: ARC_CHAIN_ID })
  const callback = useRef(onConfirmed)
  useEffect(() => {
    callback.current = onConfirmed
  })

  useEffect(() => {
    if (receipt.isSuccess) callback.current?.(hash)
  }, [receipt.isSuccess, hash])

  useEffect(() => {
    if (receipt.isError) toast.error(tr('The transaction could not be confirmed. Please try again.'))
  }, [receipt.isError])

  const run = async (submit: () => Promise<Hex>) => {
    setPending(true)
    try {
      setHash(await submit())
    } catch (error) {
      const text = parseTxError(error)
      if (text) toast.error(text)
    } finally {
      setPending(false)
    }
  }

  return {
    send: (call: ContractCall) => run(() => wallet.write(call)),
    /** Passkey wallets only: several calls in one gasless operation. */
    sendBatch: (calls: ContractCall[]) => run(() => wallet.writeBatch(calls)),
    canBatch: wallet.isPasskey,
    reset: () => setHash(undefined),
    hash,
    isPending,
    isConfirming: !!hash && receipt.isLoading,
    isSuccess: receipt.isSuccess,
  }
}
