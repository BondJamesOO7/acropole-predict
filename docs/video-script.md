# Acropole Predict: video script (3 minutes 30 seconds)

Audience: the Circle grants reviewers. Language of the narration: English (about 505 words, read at about 150 words a minute).
The "On screen" column is for you, in Portuguese, so you know what to click.

Before you record, read the checklist at the end. Do one full dry run without recording.

Important: the live site has newer screens than the ones this script was written from (cards called "ladder" with 4h, 8h, 12h and 24h windows, a shared reference price, "Claim opens in...", a "Proof" button, and stock markets). Where a line below names a button you do not see, say the same thing about the equivalent screen. The "Optional lines" under each part are for those newer features. Say them only if they are on screen.

## Timeline

| Time | Part | Goal |
|---|---|---|
| 0:00 to 0:20 | Hook | Say what it is and why it is different |
| 0:20 to 0:45 | Why Arc and USDC | Tie the product to Arc and Circle |
| 0:45 to 1:35 | Passkey wallet | Show the Circle integration and explain how it works |
| 1:35 to 2:15 | Betting | Show a real bet from the new wallet |
| 2:15 to 2:40 | Creating markets | Show that anyone can create a market |
| 2:40 to 3:10 | Results and transparency | Show how a result is checked |
| 3:10 to 3:30 | Roadmap and close | Say what comes next and where to try it |

## 0:00 to 0:20 Hook

On screen: a pagina inicial no tema escuro, com o logo e os tres cartoes de confianca. Passe o mouse devagar pelos cartoes.

Narration:
"Prediction markets let people bet on real events. Most of them are a black box: you cannot see where the result comes from. Acropole Predict is a prediction market on Arc, where every result shows its source and anyone can check it. Everything is settled in USDC."

## 0:20 to 0:45 Why Arc and USDC

On screen: a faixa "Live market data" e a faixa de numeros (mercados, carteiras, USDC apostado).

Narration:
"We built it on Arc because USDC is the native gas token, so fees are stable and predictable, and finality is fast. That makes small bets practical. Today this runs on Arc Testnet with test USDC, so nothing here is real money. These numbers are read live from the blockchain."

## 0:45 to 1:35 The passkey wallet (the Circle integration)

On screen: clique em "Passkey login". Escreva um nome. Clique em "Create passkey wallet". Mostre a janela do Windows Hello (ou do celular). Confirme. Mostre o endereco da carteira nova e, em seguida, os 5 USDC de teste chegando.

Narration:
"For people new to crypto, we use Circle Modular Wallets with passkeys. A passkey is what you already use to unlock your phone or laptop: a fingerprint, a face scan, or a device PIN. No extension, no recovery phrase.

When I click create, my device makes a secret key inside its secure chip. That key never leaves the device, and the site only receives a signature that proves it was me. Circle then creates a smart wallet linked to the passkey.

The wallet starts empty, so the app sends five test USDC automatically, and network fees are tiny, about three cents per bet, paid from the same wallet in USDC. The passkey works only on this website's address, so fake copies cannot use it."

## 1:35 to 2:15 Betting

On screen: va para "Crypto", escolha "Bitcoin". Abra um mercado aberto. Mostre a referencia de preco, o medidor "Live", o texto "Betting ends in". Clique em "Bet YES", escolha 1 USDC, mostre a estimativa de retorno e confirme. Mostre o aviso de sucesso e a aba "My bets".

Narration:
"Markets are grouped by topic and by coin. Each one is a simple question: will Bitcoin close higher than its previous close? That close is written in the question, so nobody has to guess the target.

Betting ends at least two hours before the result, so nobody bets knowing the answer. Odds come from the money on each side, and there is no fee.

I bet one USDC on YES. The app shows what I would receive if I win. I confirm with my passkey, approval and bet in one step, and my bet appears in My bets."

Optional lines (ladder cards): "Some markets come in windows of four, eight, twelve or twenty-four hours, all sharing the same reference price, so you can pick how long you want to wait."

## 2:15 to 2:40 Creating markets

On screen: clique em "Create market". Mostre os modelos e a linha "Price level". Escolha um modelo, mostre o titulo e a regra preenchidos e o aviso de fonte. Mostre rapidamente o botao "Create today's markets".

Narration:
"Anyone can create a market. A one-tap template fills in the question, the rule, and the times. The rule always names its source: CoinGecko for crypto prices, DefiLlama for Arc data, and the official Nasdaq close for stocks. The form blocks duplicates of the same asset, price and date. And with one button, the app prepares the whole day's markets, and I only sign."

## 2:40 to 3:10 Results and transparency

On screen: abra um mercado ja encerrado: mostre "Result evidence", os valores de inicio e fim e os links "Verify on CoinGecko" e "Raw data". Depois abra a pagina "Proofs".

Narration:
"When a market ends, the result comes from the source written in the rule. For two hours, the contract owner can correct a mistake. After that it is final. If nobody sets a result within three days, everybody can take back their full bet.

The Proofs page lists every market, the result recorded onchain, and what the public source says, with links to check it yourself. We show the markets that did not match, too, because transparency is the point."

Optional lines (numbers from the audit of 28 December, run `scripts/audit-markets.ts` again before you record and use the new numbers): "We checked more than three hundred markets against CoinGecko, DefiLlama and Yahoo Finance. Almost all of them match. Three early test markets did not, and they are shown openly with a note."

Optional lines (automatic settlement, only if your live site shows it): "Crypto results use the average of CoinGecko and DefiLlama. If the two sources differ by more than half a percent, no result is set and everyone is refunded after three days. Stock results use the official Nasdaq close."

## 3:10 to 3:30 Roadmap and close

On screen: abra o "Roadmap" por alguns segundos e volte para a pagina inicial com o endereco do site visivel.

Narration:
"Next, we want to bring USDC from other networks with Circle's CCTP, add Circle Gateway, automate settlement, and complete an independent audit before any mainnet launch. Acropole Predict: prediction markets you can verify, built on Arc, settled in USDC. Try it with test USDC at the address on screen. Thank you."

## Passkey in one minute (if the reviewers ask)

- What it is: a login with the fingerprint, face or PIN of your own device. It replaces the browser extension and the recovery phrase.
- Where the key lives: in the secure chip of the device. The site never sees it.
- What Circle adds: a smart wallet linked to the passkey, and paid network fees on testnet.
- Why it only works on one address: a passkey is tied to the website it was created for.
- Limits: if the device is lost and the passkey is not synced by the password manager, access is lost. We store the session in the browser, which is fine for a testnet demo but not for real funds.

## Checklist before recording

0. Click **Pull from GitHub** first, so the project here matches the live site, and check the screens named in this script exist.

1. Use the production address, not a preview address. The passkey only works there.
2. Windows Hello (a PIN) must be set up on the computer, or be ready to scan the QR code with your phone. Try the passkey once before recording.
3. Use a brand new passkey name, so the creation flow is shown from zero. The wallet must be empty, so the automatic 5 USDC shows.
4. Check that the faucet wallet has USDC (it had about 85 USDC at the last check).
5. Have one open Bitcoin market, one finished market with evidence, and the Proofs page ready.
6. Keep the language in English. Close other tabs and hide wallet extensions.
7. Do not show private keys, the `.env` file or the Vercel variables.
8. Do not claim anything that is not live. Skip the bridge if you have not tested it with real transactions. Say "audited" only after an independent audit.
9. Record at 1080p, with the browser zoom at 110% so the text is easy to read.

## Time check

About 505 words of narration at 150 words a minute is close to 3 minutes 30 seconds, with the pauses for clicking inside each part. If you run over, cut the sentence about duplicates in the "Creating markets" part and the optional lines.
