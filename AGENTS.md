# [App Name]

> Built with Arc Studio - money-powered apps in minutes

This is the **project memory** - what Arc Studio remembers about building this app. It helps future agents (or humans) understand and extend the project.

---

## What This App Does

[Brief description of what the app does and its primary use case]

## Tech Stack

- Frontend: React 18, Vite, TypeScript, Tailwind CSS
- Web3: wagmi v2, viem v2, ConnectKit
- Contracts: Solidity 0.8.28 + Foundry. Sources in `contracts/`, unit tests in `contracts/test/*.t.sol`. Build with `bun run contracts:build` (`forge build`), test with `bun run contracts:test` (`forge test`).
- Wallet: injected (MetaMask, etc.)
- Chain: Arc Testnet (Chain ID: 5042002, imported from `viem/chains`)
- Token: USDC (6 decimals) (Address: 0x3600000000000000000000000000000000000000, Chain: Arc Testnet)
- Toasts: Sonner

## Key Files

- `src/App.tsx` - Main application logic
- `src/components/` - UI components
- `src/config.ts` - wagmi config (chains, connectors, transports)

## Share links

- Starter apps already ship `getShareBase`, `buildShareLink` and `installShareSync` in `src/lib/share.ts`; import them instead of rewriting them.
- Keep shareable state in the URL path or query, not in the `#fragment`.
- Never put a secret (private key, claim secret, seed phrase, session token, API key) in the URL path or query, encoded or not: every in-app path and query is mirrored to the visitor's studio.arc.io address bar and browser history and reaches servers. A bearer claim secret goes only in the `#fragment` appended to the share link (`` `${await buildShareLink('/claim')}#${secret}` ``) and is read from `location.hash` on load. A link to the app's own share URL shown inside the app must be copy-only or open in a new tab with `target="_blank" rel="noopener noreferrer"`.
- Build every link a user copies or sends with `buildShareLink()` from `src/lib/share.ts`.
- Keep the `installShareSync()` call in `src/main.tsx` when editing it; it keeps the Studio address bar in step with in-app navigation.
- Navigate inside the app with relative links.

## To Run

```bash
bun install
bun run dev
```

## Deployed contracts

- ArcPredictionMarket (Arc Testnet, 5042002): 0x39957a46115c33ebd09dd7d958c6912dec00884b
  - Token: USDC 0x3600000000000000000000000000000000000000. Owner: platform deployer wallet.
  - Source: contracts/ArcPredictionMarket.sol. ABI: docs/ArcPredictionMarket.abi.json. Guide: docs/guia-deploy.md.

## Frontend

- `src/App.tsx` composes `WalletPanel`, `MarketCard`, `BetSheet`, `CreateSheet`. Contract reads in `src/hooks/useMarkets.ts`, writes via `src/hooks/useTx.ts`.
- Two contracts: v1 (`VITE_MARKET_ADDRESS`, ABI `src/lib/marketAbi.ts`) is legacy but still shown; v2 (`VITE_MARKET_V2_ADDRESS`, ABI `src/lib/marketAbiV2.ts`) is where new markets and bets go. v2 is deployed at 0x3c95f618a925450a9fbe9f40e1be0c3a818a2ac0 on Arc Testnet (owner and resolver 0x6400A530A213568D4227F7Dc000902d15FA4e19B, dispute window 7200 s). Restart the dev server after changing `.env`. Market ids are only unique per version: use `uid` (`<version>-<id>`).

## Circle integrations

- `src/components/BridgeSheet.tsx`: bridges testnet USDC into Arc with `@circle-fin/app-kit` (CCTP, Forwarding Service). Needs a browser wallet (not the passkey wallet).
- `src/lib/passkey.tsx` + `src/components/PasskeySheet.tsx`: passkey smart accounts via `@circle-fin/modular-wallets-core`, gas sponsored (`paymaster: true`). Needs `VITE_CLIENT_KEY` and a matching Allowed Domain and Passkey Domain in Circle Console.
- `src/lib/wallet.ts` (`useWallet`) is the single entry point for the active wallet (passkey or browser). Transactions go through `useTx` (`src/hooks/useTx.ts`).
- `src/components/Roadmap.tsx`: in-app roadmap. `docs/grant-pitch.md`: grant pitch.

## Automatic results

- Two minutes after a market's result time (`AUTO_RESOLVE_DELAY_SECONDS` in `src/lib/resolveDelay.ts`) the app refreshes the markets and calls `/api/auto-resolve` (`src/hooks/useAutoResolve.ts`, mounted in `App.tsx`). `server/autoResolve.ts` reads CoinGecko or DefiLlama through the same rule parser as the evidence panel (`parseRule` in `src/lib/marketData.ts`) and calls `resolve` with the resolver wallet (`RESOLVER_PRIVATE_KEY`). The server enforces the 2 minute wait.
- Contract v2 has a correction window (7200 s). A recorded result is shown as Resolved with a You Won / You Lost banner right away; claims open when the window ends. Payouts are pull-based (`claim`), so winners still press Claim. Pushing payouts needs a new contract.
- UI phases (`getPhase` in `src/lib/market.ts`): open, closed, resolving (result time to +2 min, with timer), resolved, refund. `userResult` gives won, lost, even or refund with the net amount. `ResultBanner` shows it.
- Sources: CoinGecko and DefiLlama as before; Nasdaq closes (NVDA, AAPL, GOOGL, TSLA, MSFT, AMZN, META, COIN, MSTR; list in `src/lib/stocks.ts`) from Yahoo Finance; US CPI (`CPIAUCNS`, year over year, one decimal) and the Fed funds upper limit (`DFEDTARU`) from FRED CSV. Yahoo and FRED block browser calls, so the browser reads them through `/api/source` (`server/sources.ts`). Rule sentences are parsed by `parseRule`; templates in `DailyBatchSheet` (stocks) and `CreateSheet` (CPI, Fed cut/hold/hike) write them. FOMC and CPI dates are in `src/lib/stocks.ts` and need a yearly refresh.
- Break-even: `kindOfNet` in `src/lib/market.ts` (under half a cent counts as even). With YES and NO in one market, My bets shows the net of both.
- Install on phones: `public/manifest.webmanifest`, manifest and icon links in `index.html`, QR modal in `src/components/MobileAppModal.tsx`.

## Vercel functions

- Files under `api/` run as plain Node ES modules on Vercel: every relative import (also inside `src/lib/*` that the functions import) needs its `.js` ending. A missing one crashes the function with ERR_MODULE_NOT_FOUND while Vite and tsc stay quiet. Run `bun run check:api` before pushing.
- `/api/auto-resolve` (GET) lists the wallet it uses and why markets are waiting (`unauthorized`, `source-unavailable`, `failed` with detail). The wallet must be the market creator, the contract resolver or owner.
- After a result: a banner at the top and a toast tell the user "You Won" or "You Lost" (`ResolvedBanner`, `useResolutionToasts`); My bets groups All / Open / Won / Lost with a total profit or loss card and a Claim button that shows its unlock time.

## Two-source check and creator liquidity

- `server/autoResolve.ts` reads each crypto price from CoinGecko and from DefiLlama prices. Both answer and agree: recorded. They differ on the outcome or by more than 1%: nothing recorded (`sources-disagree`). Only CoinGecko: recorded. Only DefiLlama: recorded only when the price is at least 0.1% from the line.
- Creator liquidity: `creatorStakes` in `src/hooks/useBetEvents.ts` sums what a market's creator bet on each side (from `BetPlaced` events); `CreatorLiquidity` shows it on the card and the creator is not counted in the bettor number. The v3 design (`contracts/ArcanoPredictV3-design.md`) makes seeding its own on-chain event.

## Translations

- Every visible text goes through `t('...')` or `T('...')` and must exist in all 14 files in `src/lib/translations/`. Run `bun run check:i18n` before pushing: it lists any text missing from a language. Roadmap and How it works are included.

## Daily batch, resolution and admin (ladder)

- `src/lib/ladder.ts` builds the batch from one start time (`ladderTimes`, `ladderMarket`, `stockSession`, `stockOpenMarket`). Betting closes 2 hours before the result (contract minimum gap), results at start + duration. The contract needs at least 2 hours between the close and the result (`MIN_RESULT_DELAY`), which all markets meet. Stocks need a start between the open and 13:30 New York time. Early-close days are skipped. Holidays are in `src/lib/templates.ts` (`MARKET_HOLIDAYS`, `EARLY_CLOSE_DAYS`) and need a yearly refresh (listed to the end of 2027).
- Rules written onchain: `price-window` (`BTC/USD price at ... [t=unix] is higher than $X (reference at ... [t=unix]: CoinGecko $a, DefiLlama $b)`) and `stock-open`. A tie is always NO. Parsed in `src/lib/marketData.ts`.
- `server/sources.ts` reads both sources (`spotPrices`, `windowPrices`, `stockOpen`). `src/lib/priceSources.ts` holds the 0.5% rule (`MAX_SOURCE_SPREAD`). `server/records.ts` saves what the resolver saw (key-value store if configured, else memory) and `/api/records` serves it to the Transparency page.
- Stock results use a single source (Yahoo Finance). No second source was specified.
- Hiding: `server/hidden.ts` keeps reason, date and admin per market. A market with bets is only flagged (`review`). The admin screen is `AdminPanel`, the results wallet alert comes from `/api/auto-resolve?status=1` (`RESOLVER_MIN_BALANCE_USDC`).
- Server code must not import through the `@/` alias (Node cannot load it). `bun run check:api` checks it.
- Batch flow (`DailyBatchSheet`): approval first, then each market is created and seeded in turn. `progress` keeps what is on chain so "Continue" reuses the same plan. `run('all')` is the full batch, `run(4|8|12|24)` only crypto of that horizon. A review of the markets is in `docs/market-review.md`.
- Market page layout: `MarketTile` (one market), `LadderTile` (horizons of one coin), `FeaturedRow`, `ChanceRing`, `BetButtons`. The full market (`MarketCard`) opens in `MarketDetailSheet`. The welcome screen is unchanged.
- Crypto field: `CoinSection` per coin (`CRYPTO_COINS`), tiles wrapped in `CoinFrame` with the colours in `src/lib/coinFrames.ts`. The horizon chips only show inside Crypto, Daily stocks only inside RWA.
- Status words: `MarketStatus` says Betting open / Betting closed / Resolving / Resolved with the clocks. The word "Closed" alone is not used. `HorizonSlot` is the fixed place for a horizon of a coin (shown when no status filter is on).
- Cards always show YES and NO (disabled once betting closes) and a "Check the details" link that opens the full card. After betting closes a Proof button opens the Proofs tab on that market only (`proofUid` in App, `focusUid` in Transparency).
- Hide reasons: duplicate, wrong-result, earlier-rule (markets created when betting closed 30 min after creation), other. `earlier-rule` has a public explanation (REASON_EXPLAIN) shown on Transparency. A market whose only bets are the creator's opening liquidity can be hidden.
- Admin tab has a "Hide" section (`HideSection`): every market with a known problem (`src/lib/problems.ts`: earlier 30 min betting rule, or a BTC reference rounded to whole dollars), all picked, hidden with one signature per reason (`hide-many` action in `server/hidden.ts`). The batch screen can create several horizons at once (checkbox chips).
- Frame colours: Bitcoin orange, Ethereum blue, Hyperliquid light green, Solana green to magenta, Arc Ecosystem slate (#64748B) to sky blue (#38BDF8), in `src/lib/coinFrames.ts`. The Admin tab only shows for a wallet in `ADMIN_ADDRESSES` or the contract owner, and saving hides needs the key-value store (`/api/hidden` answers `configured: false` without it).
- Frames now cover every asset (stocks use their badge colour, PAXG gold, Ondo silver) and are 3px thick (`FRAME_WIDTH`).
- Batch screen: a grid of checkboxes (coin x horizon for crypto, one per stock) picks exactly which markets to create; the choice is saved in localStorage (`acropole:batch-selection`), default is 4h and 8h of the four coins. Feed tiles use `TileFlow`: 2 per row inside crypto (slots only for horizons that exist, ETH/BTC 24h is an extra slot under Ethereum), 3 per row elsewhere, an incomplete last row is centered.
- Tiles show the Claim button themselves (`TileClaim`: Claim X USDC, Claim opens in {time}, or Claimed) for any wallet with a position. Asset badges are round and bigger (34px in a 48px circle).
