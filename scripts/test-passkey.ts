/**
 * End-to-end test of the passkey wallet, without a browser. It plays the part of the device with a software P-256 key
 * (the same kind of signature a fingerprint or face unlock produces), builds the Circle smart account, funds it from
 * the site's own faucet, then sends gasless bets exactly as the app does: approve and bet in one operation, twice.
 *
 * Needs VITE_CLIENT_KEY and VITE_CLIENT_URL in .env, and the market contract addresses.
 * Run with: bun run scripts/test-passkey.ts
 * It places two real bets of 1 USDC (test money) on the newest open market, from a brand new test wallet.
 */
import { createHash, createPrivateKey, createPublicKey, createSign, generateKeyPairSync } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { bytesToHex, createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { arcTestnet } from 'viem/chains'
import { createBundlerClient, toWebAuthnAccount, type P256Credential } from 'viem/account-abstraction'
import { toCircleSmartAccount, toModularTransport } from '@circle-fin/modular-wallets-core'
import { marketAbiV2 } from '../src/lib/marketAbiV2'

const clientKey = process.env.VITE_CLIENT_KEY?.trim()
const clientUrl = process.env.VITE_CLIENT_URL?.trim().replace(/\/+$/, '')
const market = process.env.VITE_MARKET_V2_ADDRESS as `0x${string}` | undefined
const SITE = process.env.TEST_SITE ?? 'https://acropole-predict.vercel.app'
const HOST = new URL(SITE).hostname
const USDC = '0x3600000000000000000000000000000000000000' as const

if (!clientKey || !clientUrl || !market) {
  console.log('Missing VITE_CLIENT_KEY, VITE_CLIENT_URL or VITE_MARKET_V2_ADDRESS in .env. Nothing was sent.')
  process.exit(2)
}

// The Circle SDK reads the site name from the browser. Here there is no browser, so say which site this is.
;(globalThis as unknown as { window: unknown }).window = { location: { hostname: HOST, protocol: 'https:', origin: SITE } }

// The bundler also checks the site the request comes from, like a browser would tell it.
const realFetch = globalThis.fetch
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (!url.startsWith(clientUrl)) return realFetch(input, init)
  const headers = new Headers(init?.headers)
  headers.set('Origin', SITE)
  return realFetch(input, { ...init, headers })
})

/** A software passkey: a P-256 key that signs what WebAuthn asks to sign. */
const KEYFILE = '/tmp/test-passkey-key.pem'
function softwarePasskey() {
  const { privateKey, publicKey } = existsSync(KEYFILE) && process.env.FRESH !== '1'
    ? (() => { const k = createPrivateKey(readFileSync(KEYFILE)); return { privateKey: k, publicKey: createPublicKey(k) } })()
    : generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  writeFileSync(KEYFILE, privateKey.export({ format: 'pem', type: 'pkcs8' }))
  const jwk = publicKey.export({ format: 'jwk' })
  const b64 = (s: string) => Buffer.from(s, 'base64url')
  const credential: P256Credential = {
    id: createHash('sha256').update(jwk.x as string).digest('base64url').slice(0, 22),
    publicKey: bytesToHex(Buffer.concat([Buffer.from([4]), b64(jwk.x as string), b64(jwk.y as string)])),
    raw: {} as P256Credential['raw'],
  }
  const getFn = (options?: { publicKey?: { challenge: BufferSource } }): Promise<Credential> => {
    const challenge = Buffer.from(options?.publicKey?.challenge as ArrayBuffer)
    const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: challenge.toString('base64url'), origin: SITE, crossOrigin: false }))
    const authenticatorData = Buffer.concat([createHash('sha256').update(HOST).digest(), Buffer.from([0x05]), Buffer.alloc(4)])
    const signed = Buffer.concat([authenticatorData, createHash('sha256').update(clientDataJSON).digest()])
    const signature = createSign('sha256').update(signed).sign(privateKey)
    const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
    return Promise.resolve({ id: credential.id, type: 'public-key', response: { authenticatorData: ab(authenticatorData), clientDataJSON: ab(clientDataJSON), signature: ab(signature) } } as unknown as Credential)
  }
  return { credential, getFn }
}

const transport = toModularTransport(`${clientUrl}/arcTestnet`, clientKey)
const client = createPublicClient({ chain: arcTestnet, transport })
const bundler = createBundlerClient({ chain: arcTestnet, transport })
const { credential, getFn } = softwarePasskey()
const account = await toCircleSmartAccount({ client, owner: toWebAuthnAccount({ credential, getFn, rpId: HOST } as Parameters<typeof toWebAuthnAccount>[0]) })
console.log('smart account', account.address)

// Fund it through the site's own faucet, like a new player would be.
const drip = await realFetch(`${SITE}/api/faucet?address=${account.address}`, { method: 'POST' })
console.log('faucet:', drip.status, JSON.stringify(await drip.json()))
const readBalance = async () => (await client.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }))
let balance = await readBalance()
for (let i = 0; i < 12 && balance === 0n; i++) {
  await new Promise((r) => setTimeout(r, 1500))
  balance = (await client.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }))
}
console.log('USDC balance:', Number(balance) / 1e6)

// The newest market that is still open for at least 10 minutes.
const count = Number(await client.readContract({ address: market, abi: marketAbiV2, functionName: 'marketCount' }))
let target = -1
for (let id = count - 1; id >= 0 && id > count - 30; id--) {
  const m = (await client.readContract({ address: market, abi: marketAbiV2, functionName: 'getMarket', args: [BigInt(id)] })) as { closeTime: bigint }
  if (Number(m.closeTime) > Math.floor(Date.now() / 1000) + 600) {
    target = id
    break
  }
}
console.log('betting on market id', target)

const approve = (amount: bigint): { to: `0x${string}`; data: Hex } => ({ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [market, amount] }) })
const bet = (id: number, yes: boolean): { to: `0x${string}`; data: Hex } => ({ to: market, data: encodeFunctionData({ abi: marketAbiV2, functionName: 'bet', args: [BigInt(id), yes, 1_000_000n] }) })

// MODE=self pays the gas from the wallet's own USDC (no sponsorship). Default tries Circle's sponsorship.
const sponsored = process.env.MODE !== 'self'
for (const [n, yes] of [[1, true], [2, false]] as const) {
  try {
    const hash = await bundler.sendUserOperation({ account, calls: [approve(1_000_000n), bet(target, yes)], ...(sponsored ? { paymaster: true as const } : {}) })
    const result = await bundler.waitForUserOperationReceipt({ hash })
    console.log(`bet ${n}: userOp success=${result.success}${result.success ? '' : ` reason=${result.reason ?? 'none'}`} gas paid by the wallet=${(Number(result.actualGasCost) / 1e18).toFixed(4)} USDC tx=${result.receipt.transactionHash}`)
  } catch (error) {
    const e = error as { shortMessage?: string; message?: string; details?: string }
    console.log(`bet ${n}: FAILED -> ${e.shortMessage ?? e.message}${e.details ? ` | ${e.details}` : ''}`)
  }
}
const after = (await client.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }))
console.log('USDC balance after:', Number(after) / 1e6)
