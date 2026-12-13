# Market and creation review (Dec 12, 2026)

Read from the chain: 73 markets on the current contract (v2). All 73 have a readable rule, every result time is at least
2 hours after betting closes, and no market is stuck past its result time.

## Results checked against the sources

Markets 44 to 71 (stocks and the first ladder markets) were recomputed with the same code the resolver uses. All 28
recorded results match the source data.

## What was wrong, and what changed

| Finding | Effect | Fix |
|---|---|---|
| CoinGecko `simple/price` rounds big prices to whole dollars (BTC 47,729 instead of 47,734.35) | The reference price of ladder markets 61, 62 and 72 shows `.00` cents for CoinGecko and an average that is not exact | The request now asks for the full price (`precision=full`) |
| Batches created only 2 markets (Dec 11) and 1 market (Dec 12), the rest never started | The wallet was asked 17+ times in a row, the batch stopped at the first rejection, and what was left had no way to continue | One button per horizon, and "Continue" that finishes a stopped batch with the same times |
| Seeds were sent after all markets were created | Markets 61, 62 and 72 exist with no seed (0 USDC on both sides) | The approval comes first, then each market is created and seeded before the next one |
| CoinGecko history older than 1 day is hourly, the code accepted points up to 10 minutes away | A market resolved late could not be checked (source unavailable) | Up to 35 minutes are accepted for prices older than a day |
| CoinGecko free use answers 429 after 2 calls a minute | The batch price read and the resolver could fail | One retry after a pause for the batch, a short pause before the same read is repeated, and points are remembered |
| Stock "opening price" was Yahoo's live daily open at creation time | It differs from the daily open Yahoo shows later in the day (see below) | The rule now says "opening price ... (Yahoo Finance, read when the market was created)" |

## Stock opening prices (Dec 11), kept as information

| Ticker | Written in the market | Yahoo daily open later that day |
|---|---|---|
| NVDA | 125.33 | 125.35 |
| AAPL | 341.13 | 341.42 |
| GOOGL | 266.02 | 266.22 |
| TSLA | 345.82 | 345.82 |
| MSFT | 436.36 | 436.99 |
| AMZN | 251.00 | 251.09 |
| META | 667.14 | 668.05 |
| COIN | 99.55 | 99.38 |
| MSTR | 63.94 | 63.88 |

The resolver compares the close with the number written in the market, so the results are right for the rule as written.
The written number is just not always the same as Yahoo's final daily open.

## Open points for the owner

- DefiLlama history sometimes returns exactly the CoinGecko number (it reads CoinGecko for old prices). In 1 of 3 checked
  moments both sources were identical. The two sources are only fully independent for recent prices.
- Set `COINGECKO_API_KEY` on Vercel. Without it the resolver and the batch share a very small rate limit.
- Holidays and early close days are listed to the end of 2027 (`src/lib/templates.ts`).


## Update: when betting closes
Betting now stays open until 2 hours before the result (the contract's minimum gap, accepted exactly): 4h markets take bets for 2h, 8h for 6h, 12h for 10h, 24h for 22h. Stocks take bets until 14:00 New York time. Markets created before this change keep their old closing time, because a market cannot be changed after it is created.
