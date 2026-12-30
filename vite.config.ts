import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { getZerionWallet } from './server/zerion.js'
import { dripTestUsdc, getFaucetStatus } from './server/faucet.js'
import { getHistoricalUsd } from './server/prices.js'
import { changeHidden, listHidden, type HideRequest } from './server/hidden.js'
import { runAutoResolve, type AutoResolveRequest } from './server/autoResolve.js'
import { getSourceValue } from './server/sources.js'
import { listRecords } from './server/records.js'
import { getStats } from './server/stats.js'

/** Serves /api/zerion-wallet and /api/faucet in the dev server, with the same code the Vercel functions run. */
function zerionDevApi(): Plugin {
  return {
    name: 'zerion-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/hidden', (req, res) => {
        const env = loadEnv(server.config.mode, process.cwd(), '')
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method === 'POST') {
          let raw = ''
          req.on('data', (chunk: Buffer) => (raw += chunk.toString()))
          req.on('end', () => {
            let body: HideRequest = {}
            try {
              body = JSON.parse(raw) as HideRequest
            } catch {
              // An unreadable body is answered as a bad request below.
            }
            void changeHidden(body, env).then((r) => send(r.status, r.body))
          })
          return
        }
        void listHidden(env).then((r) => send(r.status, r.body))
      })
      server.middlewares.use('/api/stats', (_req, res) => {
        const env = loadEnv(server.config.mode, process.cwd(), '')
        void getStats(env).then((r) => {
          res.statusCode = r.status
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(r.body))
        })
      })
      server.middlewares.use('/api/records', (_req, res) => {
        const env = loadEnv(server.config.mode, process.cwd(), '')
        void listRecords(env).then((r) => {
          res.statusCode = 200
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(r))
        })
      })
      server.middlewares.use('/api/source', (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const param = (name: string) => url.searchParams.get(name) ?? undefined
        void getSourceValue({ type: param('type'), ticker: param('ticker'), day: param('day'), month: param('month'), ids: param('ids'), base: param('base'), quote: param('quote'), t: param('t') }).then((r) => {
          res.statusCode = r.status
          res.setHeader('content-type', 'application/json')
          res.setHeader('cache-control', r.cache)
          res.end(JSON.stringify(r.body))
        })
      })
      server.middlewares.use('/api/auto-resolve', (req, res) => {
        const env = loadEnv(server.config.mode, process.cwd(), '')
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify(body))
        }
        const run = (request: AutoResolveRequest) =>
          void runAutoResolve(env, request).then(
            (r) => send(r.status, r.body),
            () => send(500, { ok: false, error: 'Unexpected server error' }),
          )
        if (req.method !== 'POST') {
          run(new URL(req.url ?? '', 'http://localhost').searchParams.get('status') === '1' ? { status: true } : {})
          return
        }
        let raw = ''
        req.on('data', (chunk: Buffer) => (raw += chunk.toString()))
        req.on('end', () => {
          let body: { version?: unknown; marketId?: unknown } = {}
          try {
            body = JSON.parse(raw) as typeof body
          } catch {
            // An unreadable body scans the latest markets instead.
          }
          run({
            version: typeof body.version === 'number' ? body.version : undefined,
            marketId: typeof body.marketId === 'number' ? body.marketId : undefined,
          })
        })
      })
      server.middlewares.use('/api/price-history', (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const env = loadEnv(server.config.mode, process.cwd(), '')
        void getHistoricalUsd(url.searchParams.get('id') ?? undefined, url.searchParams.get('date') ?? undefined, env).then((r) => {
          res.statusCode = r.status
          res.setHeader('content-type', 'application/json')
          res.setHeader('cache-control', r.cache)
          res.end(JSON.stringify(r.body))
        })
      })
      server.middlewares.use('/api/faucet', (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        const env = loadEnv(server.config.mode, process.cwd(), '')
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method === 'POST') {
          const ip = req.socket.remoteAddress ?? 'unknown'
          void dripTestUsdc(url.searchParams.get('address') ?? undefined, ip, env).then((r) => send(r.status, r.body))
          return
        }
        send(200, getFaucetStatus(env))
      })
      server.middlewares.use('/api/zerion-wallet', (req, res) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        // Read .env on every call, so a new key works without restarting the dev server.
        const env = loadEnv(server.config.mode, process.cwd(), '')
        void getZerionWallet(url.searchParams.get('address') ?? undefined, env).then((result) => {
          res.statusCode = result.status
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(result.body))
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), nodePolyfills(), zerionDevApi()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      '@tanstack/react-query',
      'wagmi',
      'wagmi/chains',
      'wagmi/connectors',
      'viem',
      'viem/chains',
      'connectkit',
      'framer-motion',
      'lucide-react',
      'sonner',
      'clsx',
      'tailwind-merge',
      'vite-plugin-node-polyfills/shims/buffer',
      'vite-plugin-node-polyfills/shims/global',
      'vite-plugin-node-polyfills/shims/process',
    ],
  },
  server: {
    allowedHosts: true,
    cors: true,
  },
})
