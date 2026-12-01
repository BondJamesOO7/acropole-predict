import { numberToHex, type Chain, type EIP1193Provider } from 'viem'
import { arbitrumSepolia, baseSepolia, sepolia } from 'viem/chains'

/** Testnets users can bridge USDC from into Arc Testnet (CCTP). */
export const BRIDGE_SOURCES = [
  { chain: baseSepolia, kitName: 'Base_Sepolia', label: 'Base Sepolia', gas: 'ETH' },
  { chain: sepolia, kitName: 'Ethereum_Sepolia', label: 'Ethereum Sepolia', gas: 'ETH' },
  { chain: arbitrumSepolia, kitName: 'Arbitrum_Sepolia', label: 'Arbitrum Sepolia', gas: 'ETH' },
] as const

export type BridgeSource = (typeof BRIDGE_SOURCES)[number]

export const BRIDGE_CHAINS: readonly Chain[] = BRIDGE_SOURCES.map((s) => s.chain)

const isUnrecognizedChain = (error: unknown) => {
  const e = error as { code?: number; data?: { originalError?: { code?: number } } }
  return e?.code === 4902 || e?.data?.originalError?.code === 4902
}

/** Adds a chain to the wallet when the wallet rejects a switch with error 4902, then retries. */
export function withAddChainFallback(provider: EIP1193Provider, chains: readonly Chain[]): EIP1193Provider {
  const send = provider.request.bind(provider) as (args: { method: string; params?: unknown }) => Promise<unknown>
  const request = (async (args: { method: string; params?: unknown }) => {
    try {
      return await send(args)
    } catch (error) {
      if (args.method !== 'wallet_switchEthereumChain' || !isUnrecognizedChain(error)) throw error
      const [{ chainId }] = args.params as [{ chainId: string }]
      const chain = chains.find((c) => c.id === Number(chainId))
      if (!chain) throw error
      await send({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: numberToHex(chain.id),
            chainName: chain.name,
            nativeCurrency: chain.nativeCurrency,
            rpcUrls: [...chain.rpcUrls.default.http],
            blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : undefined,
          },
        ],
      })
      return send(args)
    }
  }) as EIP1193Provider['request']

  // A Proxy, not a spread: wallet providers are class instances.
  return new Proxy(provider, {
    get(target, prop) {
      if (prop === 'request') return request
      const value = Reflect.get(target, prop, target) as unknown
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value
    },
  })
}
