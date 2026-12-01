import { encodeFunctionData, type Abi, type Address, type Hex } from 'viem'
import { useAccount, useSwitchChain, useWriteContract } from 'wagmi'
import { usePasskey, type RawCall } from './passkey'
import { ARC_CHAIN_ID } from './market'

export interface ContractCall {
  address: Address
  abi: Abi | readonly unknown[]
  functionName: string
  args?: readonly unknown[]
  chainId?: number
}

function encode(call: ContractCall): RawCall {
  return {
    to: call.address,
    data: encodeFunctionData({
      abi: call.abi as Abi,
      functionName: call.functionName,
      args: call.args,
    }),
  }
}

/**
 * The wallet the visitor is using: a passkey smart account (gasless, signs with a fingerprint or face)
 * or a normal browser wallet. Passkey wins when both are present.
 */
export function useWallet() {
  const wagmi = useAccount()
  const passkey = usePasskey()
  const { writeContractAsync } = useWriteContract()
  const { switchChainAsync } = useSwitchChain()

  const isPasskey = !!passkey.address
  const address = passkey.address ?? wagmi.address
  const isConnected = isPasskey || wagmi.isConnected
  const wrongChain = !isPasskey && wagmi.isConnected && wagmi.chainId !== ARC_CHAIN_ID

  /** Sends one contract call and resolves with its transaction hash. */
  const write = async (call: ContractCall): Promise<Hex> => {
    if (isPasskey) return passkey.sendCalls([encode(call)])
    if (wagmi.chainId !== ARC_CHAIN_ID) await switchChainAsync({ chainId: ARC_CHAIN_ID })
    // The ABI is generic here, so wagmi cannot narrow the call against it.
    return writeContractAsync({ ...call, chainId: ARC_CHAIN_ID })
  }

  /** Several calls in ONE gasless operation (passkey wallets only). */
  const writeBatch = (calls: ContractCall[]): Promise<Hex> => passkey.sendCalls(calls.map(encode))

  return { address, isConnected, isPasskey, wrongChain, write, writeBatch, connector: wagmi.connector }
}
