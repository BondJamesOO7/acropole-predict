# Acropole Predict

A YES/NO prediction market contract for Arc Testnet. Anyone can create a market, bet USDC on YES or NO, and winners share the losing side's pool. Unresolved markets refund everyone.

Built with [Arc Studio](https://studio.arc.io)

## Tech stack

- Solidity 0.8.28 with OpenZeppelin, built and tested with Foundry
- React, Vite, TypeScript, Tailwind CSS
- wagmi, viem, ConnectKit

## Development

Prerequisites: Bun and Foundry.

Install: `bun install`

Environment variables:

- `VITE_MARKET_V2_ADDRESS`: address of the current Acropole Predict market contract (version 2) on Arc Testnet (public value). New markets and bets go here.
- `VITE_MARKET_ADDRESS`: address of the first market contract (version 1) on Arc Testnet (public value). Its markets stay visible and usable.
- `VITE_CLIENT_URL`: Circle Modular Wallets endpoint (pre-filled, fixed value).
- `FAUCET_PRIVATE_KEY`: private key of a dedicated faucet wallet that holds **test USDC only** (server only, never prefix it with `VITE_`). Switches on automatic test USDC for new wallets: a wallet with less than 1 USDC gets a small amount, with limits per address, per IP and per day. Optional: without it the buttons open the Circle Faucet.
- `FAUCET_AMOUNT_USDC` (optional): test USDC sent per request, from 1 to 20 (default 5).
- `ZERION_API_KEY`: Zerion API key (server only, never prefix it with `VITE_`). Switches on the "Arc portfolio and activity" panel. Optional: without it the panel still shows the USDC balance and the bets read from the contract. Set it in `.env` for the dev server or in the Vercel project settings.
- `ZERION_CHAIN_ID` (optional): Zerion chain id for Arc, default `arc`.
- `ZERION_ENV` (optional): Zerion lists Arc only as a mainnet chain (chain 5042), so the default reads mainnet balances (USDC, EURC, cirBTC). The market contracts are on Arc Testnet, so the bets are read from the contracts themselves. Set it to `testnet` only if Zerion adds Arc Testnet.
- `VITE_CLIENT_KEY`: Circle client key (`TEST_CLIENT_KEY:...`) that switches on passkey login. Optional: without it the app works with browser wallets only.

Passkey login setup (Circle Console, Testnet): create a Client Key under Keys, Client Keys, and set its Web Allowed Domain to the exact hostname where the app runs. Then, under Wallets, Modular Wallets, Passkey, set the Domain Name to the same hostname. Passkeys are tied to that hostname, so the preview and each deployed site need their own matching entry. Restart the dev server after changing `.env`.

What the app does: connect a wallet, create markets, bet USDC on YES or NO, set the result as the market creator, and claim winnings or refunds. It also shows a live feed of the latest bets, a top bettors ranking by total USDC wagered, and a faucet shortcut when the wallet has no USDC. Market cards show live odds, pool sizes, a closing countdown and the number of bettors. Bets use a quick-amount panel with a payout preview, and a "My bets" tab tracks status, returns, claims and approximate PnL. New markets can have a category, a description, a custom closing time and optional starting liquidity. It also lets people bring test USDC into Arc from Base, Ethereum or Arbitrum testnets with Circle App Kit, sign in with a passkey wallet (Circle Modular Wallets, gasless) and read the project roadmap. The app can be read in 15 languages, one per Arc House regional chapter language, in three groups of five (Americas and Europe: English, Portuguese, Spanish, French, Italian. Europe, Middle East and Africa: Greek, Turkish, Arabic, Urdu, Swahili. Asia: Chinese, Korean, Hindi, Bengali, Vietnamese), with right-to-left layout for Arabic and Urdu. Pick the language in the header menu. Market titles and descriptions stay in English. Every market that has passed its result time shows the numbers behind the result (prices from CoinGecko or Arc data from DefiLlama) with links to check them, and each bet shows whether it won or lost. Five minutes after a result time the page refreshes by itself, and it refreshes again when someone returns to the tab. A wallet panel shows the wallet's USDC, EURC and cirBTC balances on Arc and its recent actions on the market contracts (Zerion). A live data strip shows prices from CoinGecko and Arc chain data from DefiLlama, and the person who sets a result can check the numbers in the source before confirming. A "Set up your wallet" guide adds Arc Testnet to the wallet in one click (with the network details to copy by hand) and links to the faucet for free test USDC. A light/dark theme toggle is in the header; the choice is remembered in the browser.

Run the app: `bun run dev`

Build the contracts: `bun run contracts:build`

Test the contracts: `bun run contracts:test`

## Direction

Today the app lets people bring test USDC to Arc from Base, Ethereum and Arbitrum testnets. The goal is that, in the future, anyone can bet with USDC from any network that Circle's CCTP connects to Arc, with the bridge and the bet in one flow. See the Roadmap page in the app.

## Docs

- `docs/grant-pitch.md`: grant pitch, milestones and demo script (English)
- `docs/guia-deploy.md`: step-by-step guide in Portuguese (how it works, network details, faucet, checklist)
- `docs/ArcPredictionMarket.abi.json`: contract ABI for the frontend

## Server route (Zerion)

`api/zerion-wallet.ts` and `api/faucet.ts` are Vercel functions (Zerion with `ZERION_API_KEY`, and the faucet with `FAUCET_PRIVATE_KEY`), so the keys never reach the browser. In the dev server the same code runs as a middleware, so it works in the preview once the key is in `.env`. A static deployment (only the built files) has no server routes: there the panel falls back to reading the user's bets from the contract. To use Zerion and the faucet on a live site, deploy the project to Vercel from its source (with the `api/` folder) and add the keys in the project settings. Step by step: `docs/publicar-com-servidor.md` (in Portuguese).
