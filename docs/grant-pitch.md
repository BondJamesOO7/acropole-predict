# Acropole Predict: grant pitch

> Status: draft for review. Everything described as "live" runs on Arc Testnet with test USDC. Check the current requirements on Circle's official grants page before applying, because program details change.

## One line

A USDC prediction market on Arc where anyone can create a YES/NO market, bet from a passkey wallet with no gas fees, and bring liquidity in from other chains with Circle's own tools.

## The problem

- Prediction markets are one of the clearest uses of a stablecoin, but most are hard for newcomers: they need a browser wallet, a native gas token and a bridge before a first bet.
- Resolution and payouts are often opaque. People do not know if funds can get stuck.

## The product (what exists today)

- **Contract (Arc Testnet):** a fixed, ownerless-by-design pool market in USDC. Winners split the losing side's pool. No fee. If nobody resolves a market within 3 days, or nobody bet on the winning side, everyone gets their bet back, so funds cannot get stuck.
- **App:** live odds and pools, a bet panel with a payout preview, a My bets view with status, claims and approximate PnL, market creation with category, description, closing time and seed liquidity, live activity feed and a top-bettors leaderboard, light and dark themes.
- **Quality work done:** a security review of the contract, static analysis and a 56-test Foundry suite (unit, fuzz and invariants).

## Where Arc and Circle products sit in the build

| Product | Role | Status |
| --- | --- | --- |
| Arc | Settlement. USDC is the gas token, so costs are predictable | Live on testnet |
| USDC | Every bet, payout and refund | Live on testnet |
| Circle App Kit (CCTP) | "Bridge USDC to Arc" panel with Circle's Forwarding Service. Three source testnets today. Goal: any network that Circle connects to Arc, and a single bridge-and-bet step | Built, to be shown in the demo video |
| Circle Modular Wallets | Passkey sign in, fees paid in USDC (sponsored gas is planned, it needs Circle to enable it for the account) | Live on testnet |
| CoinGecko API | Live prices and the resolution source for crypto markets, with a data check for the person who sets the result | Live in the app |
| DefiLlama API | Arc chain TVL and stablecoin supply, shown live and used for Arc ecosystem markets | Live in the app |
| Circle Gateway | One USDC balance across chains | Planned |

## Roadmap and milestones

Each milestone is something a reviewer can check without trusting a pitch.

1. **Milestone 1: testnet product with Circle integrations (current).** Market app live, bridge panel and passkey login working on Arc Testnet, public demo link, demo video showing: sign in with passkey, bridge test USDC to Arc, create a market, bet, resolve, claim.
2. **Milestone 2: better markets and wider onboarding.** Bet with USDC from any network Circle connects to Arc (more source networks, then bridge and bet in one step), disputable results with a challenge window, one-tap 24 hour market templates, stablecoin FX markets, Gateway unified balance, and more betting tokens starting with EURC only if there is demand (kept for the mainnet stage).
3. **Milestone 3: security.** Independent audit of the market contract and the result flow, public report, fixes verified.
4. **Milestone 4: mainnet launch.** Deployment by the project owner after the audit, conservative deposit limits at first, optional small protocol fee published before launch, multisig-controlled safety controls.

## Why this fits

- Prediction markets are on the list of areas Circle says it wants to fund (as reported publicly; confirm on the official page).
- The app is already a working product, not a deck, and already uses Arc and Circle products in the user journey.
- Deployment itself is a planned milestone, so funding maps directly to the audit and launch costs.

## Demo script (2 minutes, for the video)

1. Open the app. Show the roadmap page so reviewers see where Arc and Circle products fit (15 s).
2. Sign in with a passkey. Show the new wallet address (15 s).
3. Open "Bridge USDC to Arc", bridge 1 USDC from Base Sepolia, show the steps finishing and the balance on Arc (35 s).
4. Create a 1 hour market with 1 USDC seed on each side. Show the preview card first (20 s).
5. Place a bet from the passkey wallet. Show the success animation and the My bets entry (20 s).
6. Show the activity feed and leaderboard updating (10 s).
7. Close with the milestones and the audit plan (15 s).

## Risks and how they are handled

| Risk | Handling |
| --- | --- |
| Creator-set results can be abused | Today the creator or the owner sets the result and, if they do not, all bets are refunded. Milestone 2 adds disputes |
| Contract bugs | Review, fuzz tests and invariants today; independent audit before mainnet (Milestone 3) |
| Passkey and bridge flows depend on external services | Both are optional paths; a normal browser wallet works without them |
| Legal and regulatory rules for betting products differ by country | Legal review before any mainnet launch |

## What is not claimed

- No mainnet deployment yet, no real-money volume and no third-party audit yet.
- The bridge panel and the passkey login are built but their end-to-end test with live accounts is part of Milestone 1.
