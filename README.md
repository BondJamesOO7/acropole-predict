# Acropole Predict

A YES/NO prediction market on Arc Testnet. Anyone can create a market, bet test USDC on YES or NO, and winners share the losing side's pool. If a result is never set, everyone gets their bet back.

Built with [Arc Studio](https://studio.arc.io)

Source code: https://github.com/BondJamesOO7/acropole-predict

**Testnet only.** It uses test USDC with no real value. Independent project, not affiliated with or endorsed by Circle or Arc.

## What you can do

- Create a market with a title, category, closing time and optional starting liquidity. One-tap templates cover BTC, ETH, SOL, HYPE, nine Nasdaq stocks, Arc network numbers, US CPI and Fed rate decisions.
- Bet USDC on YES or NO. Bets close at least 2 hours before the result time.
- Follow a live countdown, odds, pool sizes and the number of bettors.
- See the proof behind every result: the prices or numbers from CoinGecko or DefiLlama, with links to check them yourself, and whether the result set onchain matches.
- Results are recorded automatically 2 minutes after a market's result time, from the official source: CoinGecko (crypto), DefiLlama (Arc), Yahoo Finance (Nasdaq stocks NVDA, AAPL, GOOGL, TSLA, MSFT, AMZN, META, COIN, MSTR) and FRED (US CPI and Fed rate decisions). No result is set by hand. A market shows Open, then Closed, then Resolving... with a countdown, then Resolved.
- See at a glance whether you won or lost: a green "You Won +$12.50" or red "You Lost -$5.00" banner on the market and in My bets, a soft green or red card and a Won or Lost badge. Markets you did not bet on look normal.
- Claim your payout once the result is final. A Break-even result (nobody bet against you) returns exactly your stake, with no fee, and you claim it like any payout. If nobody bet on the winning side, or no result is set within 3 days, every bet is refunded in full.
- The market creator bets the same amount on YES and NO, so new bettors never find an empty market. It is shown on the market as creator liquidity, so everybody can see it. The creator's opening liquidity is not announced as a Break-even result, it just comes back to the creator.
- A daily batch, started by hand from the creator wallet, creates four markets per coin (BTC, ETH, SOL, HYPE at 4h, 8h, 12h and 24h) that share one reference price (the average of CoinGecko and DefiLlama), an ETH/BTC market at 24h, and "close higher than the open" markets for Nasdaq stocks after the open. The batch is blocked when the two price sources differ by more than 0.5%. The batch screen also has one button per horizon (4h, 8h, 12h, 24h) that creates only that horizon, and a Continue button that finishes a batch that was stopped.
- Results come 2 minutes after the result time from the same two sources. If they differ by more than 0.5%, no result is set and the 3 day refund applies. The Transparency page shows the reference, both source prices with their times and the decision. On a tie, NO wins.
- All times show UTC with the local time next to them.
- The markets page is a grid of compact tiles (question, chance of YES, YES and NO buttons, pool) with a featured row on top. A tile opens the full market details.
- Inside Crypto, each coin (Bitcoin, Ethereum, Hyperliquid, Solana) has its own section with its markets and its own frame colour (orange, blue, light green, green to magenta). Every coin always shows its four horizons (4h, 8h, 12h, 24h) in fixed places, each with the newest market, its status (Betting open, Betting closed, Resolving, Resolved) and two clocks: time left to bet and time left to the result. Older markets are one tap away. The admin has a Hide section that lists every market with a known problem and hides the picked ones with a public reason, one signature per reason. The batch screen has a checkbox for every market (each coin at each horizon, each stock), remembers the choice, and creates exactly the ticked ones. Cards show YES and NO and a "Check the details" link; after betting closes a Proof button opens the Proofs tab on that market. Every card keeps the same standard size in every state (betting open, closed, resolving, resolved, claimed); only a pending notice, such as a claim countdown, makes one taller for a while. In the earlier-markets ladders (one coin from one batch, with its horizons) an Open and a Closed tab choose which horizons are listed. The horizon filters stay visible, and RWA has a Daily stocks filter.
- Admins can hide a market without bets (with a reason, signed in the wallet) or flag a market with bets as "Result under review". Hidden markets are listed on the Transparency page. The admin screen warns when the results wallet is low on USDC.
- Install the app on Android and iPhone: open it from a QR code and add it to the home screen.
- Set up a wallet in a few clicks: add Arc Testnet, get free test USDC, or sign in with a passkey (no extension, no seed phrase).
- Bring test USDC from Base, Ethereum or Arbitrum testnets to Arc with Circle App Kit.
- Read the app in 15 languages (market titles and descriptions stay in English).
- Read the project roadmap inside the app.

## Live contracts (Arc Testnet)

| Version | Address |
|---|---|
| v2 (current, with result time, dispute window and owner) | `0x3c95f618a925450a9fbe9f40e1be0c3a818a2ac0` |
| v1 (first version, markets still readable and claimable) | `0x39957a46115c33ebd09dd7d958c6912dec00884b` |

## Tech stack

- Solidity 0.8.28 with OpenZeppelin, built and tested with Foundry
- React, Vite, TypeScript, Tailwind CSS
- wagmi, viem, ConnectKit
- Circle App Kit and Circle Modular Wallets
- CoinGecko, DefiLlama, Yahoo Finance, FRED and Zerion data

## Development

Prerequisites: [Bun](https://bun.sh) and [Foundry](https://getfoundry.sh).

```bash
bun install        # install dependencies
bun run dev        # start the app on http://localhost:5173
bun run build      # production build into dist/
bun run check      # lint and type check
bun run check:api  # make sure the server functions will start on Vercel
bun run check:i18n # make sure every text is translated in all 14 languages
bun run contracts:build   # compile the contracts
bun run contracts:test    # run the contract tests
```

### Environment variables

Copy `.env.example` to `.env` and fill in the values. Names ending in nothing special are server-side secrets and must never start with `VITE_`.

| Name | Purpose |
|---|---|
| `VITE_MARKET_V2_ADDRESS` | Address of the current market contract (v2). New markets and bets go here. |
| `VITE_MARKET_ADDRESS` | Address of the first contract (v1). Its markets stay visible and usable. |
| `VITE_CLIENT_URL` | Circle Modular Wallets endpoint (pre-filled). |
| `VITE_CLIENT_KEY` | Optional. Circle client key that turns on passkey login. |
| `FAUCET_PRIVATE_KEY` | Optional, server only. Key of a dedicated wallet holding **test USDC only**. Turns on automatic test USDC for new wallets. |
| `RESOLVER_PRIVATE_KEY` | Optional, server only. Key of the wallet that is the owner or resolver of the market contract. It records results automatically. `ORACLE_PRIVATE_KEY` is read as a second name. Other keys, such as the faucet key, are never used for this. Without a key, results are set by hand by the market creator. The wallet must be the creator, resolver or owner of the markets (the contract owner can add it with `setResolver`). Open `/api/auto-resolve` in a browser to see which wallet is used and why a market is waiting. Use a test wallet only. |
| `CRON_SECRET` | Optional, server only. Any long random text. When set, the daily scan of `/api/auto-resolve` only runs for requests that carry it (Vercel adds it to its own cron calls). Results of one named market are not affected. |
| `FAUCET_AMOUNT_USDC` | Optional. Test USDC sent per request, 1 to 20 (default 5). |
| `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` | Optional, server only. A small Upstash Redis (or the Vercel KV integration, which sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`). It stores the markets the admin hid, so they are hidden for everybody. |
| `RESOLVER_MIN_BALANCE_USDC` | Optional, server only. Alert level for the results wallet balance, in USDC (default 1). |
| `ADMIN_ADDRESSES` | Optional, server only. Extra admin wallets, separated by commas. The owner of the current contract is always an admin. |
| `COINGECKO_API_KEY` | Recommended, server only. Free CoinGecko demo key. Automatic results read past prices from CoinGecko, which limits calls from shared servers hard; with a key it rarely does. Without one, a backup price source is used when CoinGecko refuses. |
| `ZERION_API_KEY` | Optional, server only. Turns on Arc balances from Zerion. |
| `ZERION_ENV` | Optional. Leave empty (Zerion covers Arc mainnet). Set `testnet` only if Zerion adds Arc Testnet. |
| `ZERION_CHAIN_ID` | Optional. Zerion chain id for Arc (default `arc`). |
| `RPC_PROXY_BASE_URL` | Optional outside Arc Studio. Provisioned by Arc Studio. |

Without the optional values the app still works: passkey login, the automatic faucet and Zerion are simply switched off, and the buttons fall back to the Circle Faucet link and to reading bets from the contract.

### Passkey login

In the Circle Console (Testnet), create a Client Key and set its Allowed Domain to the exact hostname where the app runs. Under Wallets, Modular Wallets, Passkey, set the Domain Name to the same hostname. Passkeys are tied to that hostname, so every deployment needs its own entry. Restart the dev server after changing `.env`.

### Publishing with the server functions

`api/faucet.ts`, `api/zerion-wallet.ts`, `api/source.ts` and `api/auto-resolve.ts` are Vercel functions. The automatic results run when someone has the app open; a daily job (`vercel.json`) is the backup. A static upload has no server routes, so deploy from this repository on Vercel and add the variables in the project settings. Step by step (in Portuguese): `docs/publicar-com-servidor.md`.

## More documents

- `docs/grant-pitch.md`: pitch for the Circle developer grant
- `docs/grant-gap-analysis.md`: what the grant asks for and what is still missing
- `contracts/ArcanoPredictV2-design.md`: design of the v2 contract
- `contracts/ArcanoPredictV3-design.md`: draft design of the next contract (per-market correction window, disputes by anyone, seeded creation). Needs an independent audit before any real-money use
- `docs/eurc-plan.md`: plan for EURC markets (postponed until there is demand)
