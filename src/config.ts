/**
 * wagmi configuration
 * Built with Arc Studio — https://studio.arc.io
 */

import { http, createConfig } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import { arbitrumSepolia, arcTestnet, baseSepolia, sepolia } from 'viem/chains'
import { injected } from 'wagmi/connectors'
import { registerChain } from './tracing'
import { requireChain } from './onchain-facts'

// Pre-register chain RPC URLs so trace events show correct chain names immediately
registerChain(arcTestnet.id, arcTestnet.rpcUrls.default.http[0])

export const config = createConfig({
  // Base, Ethereum and Arbitrum testnets are only used as bridge sources (USDC into Arc).
  chains: [arcTestnet, baseSepolia, sepolia, arbitrumSepolia, mainnet], // mainnet needed for ENS resolution
  connectors: [injected()],
  transports: {
    [arcTestnet.id]: http(requireChain(arcTestnet.id).rpcUrls[0]),
    [baseSepolia.id]: http(),
    [sepolia.id]: http(),
    [arbitrumSepolia.id]: http(),
    [mainnet.id]: http(), // ENS resolution uses mainnet
  },
})
