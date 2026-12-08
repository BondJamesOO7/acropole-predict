# ArcanoPredictMarket V3: Design Doc

## 1. Metadata

| Field | Value |
|---|---|
| Status | Draft (no code written yet) |
| Authors | Acropole team |
| Target chain | Arc Testnet first. Mainnet only after the gates in section 20 |
| Language / toolchain | Solidity 0.8.28, Foundry, OpenZeppelin 5.x |
| Replaces | `ArcanoPredictMarket` (v2, `contracts/ArcanoPredictMarket.sol`) |

Review tracker (check only when the review closes):

- [ ] Design review
- [ ] Security review (independent audit, see section 20)
- [ ] Operations review (keys, monitoring, incident playbook)
- [ ] Compliance review (prediction markets are regulated in many countries)

## 2. Action Items (living)

- Decide the bounty and treasury model for disputes (section 19, decision D5).
- Decide the protocol fee for launch. Default is 0.
- Pick the multisig signers and the timelock delay.

## 3. Goals and Non-Goals

Goals

- A result can be contested by anyone, not only by the owner, during a window that fits the market.
- The correction window is chosen per market and grows with the size of the pool.
- Opening liquidity from the creator is recorded on chain as its own fact, not mixed with ordinary bets.
- No single key can move user funds or decide a result on its own.
- Exit is always possible: claims and refunds can never be paused.

Non-Goals

- No on-chain price oracle. Results come from an off-chain resolver that reads public sources.
- No token, no governance vote, no upgradeable proxy.
- No support for fee-on-transfer or rebasing tokens. The token is USDC only.
- No cross-chain markets.

## 4. Requirements

Functional

1. Create a YES/NO market with a close time, a result time, a dispute window and a rule hash.
2. Create a market and seed both sides in one transaction.
3. Bet USDC on YES or NO until the close time.
4. The resolver proposes a result after the result time. The result becomes final after the dispute window.
5. Anyone may dispute a proposal inside the window by posting a bond.
6. A disputed market is settled by the owner (multisig) within the arbitration period, otherwise everyone is refunded.
7. Winners claim a share of the pool. Everyone is refunded when the market is cancelled, unresolved after the deadline, or has no winners.

Security (each one is a test)

- S1. No path lets a non-resolver propose a result.
- S2. No path lets anyone but a disputer, within the window, open a dispute.
- S3. The USDC balance of the contract is always at least the sum of unclaimed payouts, refunds and bonds.
- S4. A claim or refund can never be blocked by pause, by the owner or by the resolver.
- S5. A result, once final, cannot change.
- S6. One blocked USDC address can only block its own claim, never anyone else's.
- S7. The sum of all payouts for a market never exceeds the market pool.

## 5. Terminology and Actors

- **Pool**: all USDC bet on one market. **Seed**: the creator's opening liquidity, placed on both sides.
- **Proposal**: a result put forward by the resolver. **Dispute window**: time during which a proposal can be contested.
- **Bond**: USDC a disputer locks to open a dispute. **Arbitration**: the owner's final decision on a disputed market.

| Actor | On/off chain | Trust | What it can do |
|---|---|---|---|
| Bettor | On chain | Untrusted | Bet, dispute, claim |
| Market creator | On chain | Untrusted | Create markets, seed them |
| Resolver | Hot key, off-chain service | Semi-trusted | Propose results |
| Owner | Multisig + timelock | Trusted | Settle disputes, set limits, set resolver, set treasury |
| Pauser | Separate key | Semi-trusted | Pause new bets and new markets only |
| Disputer | On chain | Untrusted | Contest a proposal with a bond |

## 6. Language and Runtime

- Solidity 0.8.28 (checked arithmetic), EVM version `cancun`. `forge` locked in `.foundry-version`.
- OpenZeppelin: `Ownable2Step`, `ReentrancyGuard`, `SafeERC20`, `Math.mulDiv`, `Pausable`.
- Forked from v2: the pull-payment claim model and the payout bookkeeping (`PayoutState`). Changed: per-market window, disputes, seeded creation, caps, pauser.

## 7. Transaction and Execution Model

Every function is atomic. External calls happen only in `bet`, `createMarketWithSeed`, `dispute`, `claim`, `settleDispute` (bond transfers) and always after state is written (checks, effects, interactions). All of them are `nonReentrant`.

## 8. Chain Standards and Interfaces

- ERC-20 (USDC, 6 decimals) through `SafeERC20`. The token address is immutable and checked for code at deploy.
- On Arc, USDC is also the gas token. The contract never handles the native balance and has no `receive` function.
- No EVM-to-other-chain mapping. N/A.

## 9. Architecture Overview

```mermaid
sequenceDiagram
    participant C as Creator
    participant M as Market contract
    participant B as Bettor
    participant R as Resolver service
    participant D as Disputer
    participant O as Owner (multisig)
    C->>M: createMarketWithSeed(...)
    B->>M: bet(id, side, amount)
    R->>R: read CoinGecko + DefiLlama, compare
    R->>M: propose(id, yesWins)
    alt nobody disputes
        M-->>B: final after window
        B->>M: claim(id)
    else dispute
        D->>M: dispute(id) + bond
        O->>M: settleDispute(id, yesWins)
        B->>M: claim(id)
    end
```

Flow of funds

| Step | Who moves what | Invariant |
|---|---|---|
| Seed / bet | Bettor to contract, `amount` | pool(side) += amount, contract balance += amount |
| Dispute | Disputer to contract, `bond` | bonds[id] = bond, contract balance += bond |
| Settle dispute | Contract returns or forwards the bond | bonds[id] = 0 |
| Claim | Contract to winner, `payout` | sum of claimed payouts <= pool |
| Refund | Contract to bettor, own stake | refunded <= own stake |

Resting invariant: balance of USDC in the contract = unclaimed payouts + unclaimed refunds + open bonds. Rounding dust stays with the last claimant (as in v2), so dust never accumulates.

Dependencies: USDC contract (Circle), off-chain resolver service (`server/autoResolve.ts`), CoinGecko and DefiLlama, a multisig (Safe).

## 10. Contract Design

### Roles

| Role | Holder | Permissions | Why it exists |
|---|---|---|---|
| owner | Multisig behind a timelock, `Ownable2Step` | `settleDispute`, `setResolver`, `setPauser`, `setLimits`, `setTreasury`, `setFee` (capped) | Final authority, slow and visible |
| resolver | One hot key | `propose` | Automatic results; cannot touch funds |
| pauser | Separate key | `pause`, `unpause` | Stops new risk quickly; cannot settle or block exits |

No `renounceOwnership` (reverts). No role can withdraw pool funds.

### Storage

```solidity
struct Market {
    string question;          // human text
    bytes32 ruleHash;         // keccak256 of the rule sentence; the resolver must use the same rule
    address creator;
    uint64 closeTime;
    uint64 resultTime;
    uint32 disputeWindow;     // seconds, per market
    Status status;            // Open, Proposed, Disputed, Final, Cancelled
    bool yesWins;
    uint64 proposedAt;
    uint64 disputedAt;
    uint256 totalYes;
    uint256 totalNo;
}
struct Position { uint256 yesStake; uint256 noStake; bool claimed; }
struct Dispute  { address disputer; bool claimedYesWins; uint256 bond; }
struct Limits   { uint256 maxPoolPerMarket; uint256 maxStakePerWallet; uint256 largePool; }
```

Mappings: `markets[id]`, `positions[id][user]`, `disputes[id]`, `payoutStates[id]` (remaining pool and remaining winning stake, as in v2). Immutable: `usdc`. Not upgradeable, so no storage layout rules apply.

### Constants

| Name | Value | Meaning |
|---|---|---|
| `MIN_WINDOW` | 2 hours | Shortest correction window |
| `MAX_WINDOW` | 7 days | Longest correction window |
| `LARGE_POOL_MIN_WINDOW` | 24 hours | Floor for pools above `limits.largePool` |
| `ARBITRATION_PERIOD` | 7 days | Time the owner has to settle a dispute |
| `RESOLUTION_TIMEOUT` | 3 days | After the result time, no proposal means refunds |
| `MIN_BOND` | 25 USDC | Smallest dispute bond (a launch value to review) |

### Write functions

| Function | Caller | State changed | Events | Reverts when |
|---|---|---|---|---|
| `createMarket(question, ruleHash, closeTime, resultTime, window)` | Anyone | New market | `MarketCreated` | Not paused; close in the past; result under close + 2h; window outside [MIN, MAX] |
| `createMarketWithSeed(..., seedPerSide)` | Anyone | New market, both sides get `seedPerSide`, creator position set | `MarketCreated`, `CreatorLiquidity(id, creator, seedPerSide)` | As above; `seedPerSide` is 0; pool cap exceeded |
| `bet(id, isYes, amount)` | Anyone | Pool and position | `BetPlaced` | Paused; after close; amount 0; over `maxPoolPerMarket` or `maxStakePerWallet` |
| `propose(id, yesWins)` | Resolver | Status Open to Proposed | `ResultProposed(id, yesWins, finalizesAt)` | Not resolver; before result time; after result time + 3 days; already proposed |
| `dispute(id, claimedYesWins)` | Anyone | Status Proposed to Disputed, bond stored | `ResultDisputed` | Window over; claim equals the proposal; bond under `max(MIN_BOND, 1% of pool)`; already disputed |
| `settleDispute(id, yesWins)` | Owner | Status Disputed to Final, bond returned or sent to treasury | `DisputeSettled(id, yesWins, bondReturned)` | Not disputed; arbitration period over |
| `finalize(id)` | Anyone | Records finality, initialises payouts | `MarketFinalized` | Window not over; disputed |
| `claim(id)` | Bettor | Position claimed, USDC out | `Claimed` | Not final or refundable; already claimed; nothing to claim |
| `pause()` / `unpause()` | Pauser | Paused flag | `Paused` / `Unpaused` | Not pauser |
| `setResolver`, `setPauser`, `setLimits`, `setTreasury` | Owner | Config | One event each | Zero address |

`claim` and `finalize` have no `whenNotPaused`. A market is refundable when: no proposal by result time + 3 days, a dispute is not settled within the arbitration period, the winning side has no stake, or it was cancelled.

Pseudocode of the window rule in `createMarket`:

```text
floor = MIN_WINDOW
if limits.largePool > 0 and (expected pool is large) -> floor = LARGE_POOL_MIN_WINDOW
```

The pool is unknown at creation, so the window is re-checked at `propose`: if the pool is above `largePool` and the window is under 24 hours, `finalizesAt = proposedAt + max(window, 24 hours)`. The effective window is stored at proposal time and cannot shrink afterwards.

### Events

`MarketCreated`, `CreatorLiquidity`, `BetPlaced`, `ResultProposed`, `ResultDisputed`, `DisputeSettled`, `MarketFinalized`, `Claimed`, `Paused`, `Unpaused`, `ResolverChanged`, `LimitsChanged`. Market id and user are indexed for monitoring.

## 11. Deployment and Initialization

- Constructor: `usdc`, `initialOwner` (the multisig), `resolver`, `pauser`, `treasury`, `limits`. No `initialize`, no proxy.
- Runbook: (1) deploy from a throwaway deployer key; (2) the constructor sets the multisig as owner, so no ownership transfer is needed; (3) verify source on the explorer; (4) set low launch limits; (5) fund the resolver wallet with a small gas balance.
- Minimum balance after deploy: the contract holds 0 USDC. The deployer key holds no role afterwards.

## 12. Upgradeability

None. The contract is immutable so a reviewer audits exactly what runs. Migration story: contract switch. A new version gets a new address, the app lists both (as it does today for v1 and v2), old markets finish on the old contract, and new markets go to the new one. Users never have to move funds.

## 13. Key Management and Signing

| Key | Where | Rotation |
|---|---|---|
| Owner | Safe multisig (hardware wallets), timelock on config changes | Two-step transfer |
| Resolver | Hot key in the server environment, small gas balance only | `setResolver` any time, by the owner |
| Pauser | Separate hot key or Safe module | `setPauser` |

No off-chain signatures are used. No EIP-712, no Permit2.

## 14. Security Considerations

| Vulnerability | Applicable? | Mitigation |
|---|---|---|
| Reentrancy | Yes (USDC transfers) | State written first, `nonReentrant` on every transfer path |
| Access control | Yes | Roles table in section 10; every privileged function listed |
| Integer overflow | Checked by 0.8; `unchecked` not used | `Math.mulDiv` for payouts |
| Unchecked external call | Yes | `SafeERC20` only |
| Fee-on-transfer / rebasing | No | Token is fixed to USDC; balance-delta check on `bet` for safety |
| Signature replay | N/A | No signatures |
| Front-running / MEV | Low | Bets close before the result time; the result is proposed after |
| Flash-loan / price manipulation | N/A | No on-chain price used |
| Oracle manipulation | Yes, off-chain | Two sources must agree; dispute window; bond |
| Denial of service | Yes | Pull payments only, no loops over users |
| Delegatecall / proxy | N/A | No proxy |
| Timestamp dependence | Yes | Windows are hours or days; seconds of drift do not matter |
| Approval persistence | Yes | The app approves the exact amount |
| Centralization | Yes | Multisig + timelock; disputes open to anyone; exits cannot be paused |
| USDC blocklist or pause by the issuer | Yes | Pull payments: one blocked address only blocks itself. A pause of USDC itself is outside this contract's control and is disclosed to users |
| Griefing disputes | Yes | Bond scales with the pool; lost bonds go to the treasury |
| Dust | Yes | Last claimant receives the exact remainder |

## 15. Trust Model and Threat Analysis

| Key compromised | Worst case | Mitigation | Detection |
|---|---|---|---|
| Resolver | Proposes wrong results | Cannot finalize before the window; anyone can dispute; pauser can stop new markets | Alert on every `ResultProposed`, compared with the two-source check |
| Pauser | Stops new bets and markets | Claims still work; owner replaces the pauser | Alert on `Paused` |
| Owner (multisig) | Settles a dispute wrongly, changes limits | Threshold of signers, timelock on config, disputes expire into refunds | Alert on every owner event |
| Disputer | Spam disputes | Bond | `ResultDisputed` rate |

No role can move pool funds to itself. The owner can only choose between YES and NO on a disputed market.

## 16. Emergency Response and Circuit Breakers

- `pause()` stops `createMarket*` and `bet`. It never stops `claim`, `finalize` or refunds.
- Limits (`maxPoolPerMarket`, `maxStakePerWallet`) cap the loss of any single incident.
- Playbook: (1) pause; (2) disable the resolver with `setResolver`; (3) for each affected market, dispute with a bond or let the owner settle; (4) publish what happened; (5) unpause only after the cause is fixed.
- Rescue of tokens sent by mistake: an owner-only function that can never touch USDC (the pool token).

## 17. Failure Scenarios

| Scenario | What happens | Why funds stay safe |
|---|---|---|
| Resolver service is down | No proposal by result time + 3 days | Refund mode for everyone |
| Both price sources disagree | The service records nothing and flags it | Nothing is final; a person decides |
| Wrong result proposed | Anyone disputes inside the window | Owner settles; bond returned if the dispute was right |
| Owner never settles a dispute | After 7 days the market is refundable | Everyone gets their own stake back |
| `claim` transfer reverts (address blocked by USDC) | Only that claim reverts | Position stays unclaimed, other claims work |
| A bet makes the pool exceed the cap | The bet reverts | No state change |

## 18. Worked Example

1. Alice calls `createMarketWithSeed("Will ETH close higher on Dec 9?", hash, close, result, 6 hours, 5 USDC)`. Her 5 USDC YES and 5 USDC NO are placed in one transaction and `CreatorLiquidity(id, alice, 5)` is emitted. The app shows "Creator liquidity".
2. Bob bets 10 USDC on YES. Pool: YES 15, NO 5.
3. After the result time the service reads both sources and calls `propose(id, false)`. `finalizesAt = now + 6 hours`.
4. Nobody disputes. After 6 hours anyone calls `finalize` (or Alice claims directly). NO wins: Alice's NO stake of 5 receives the whole 20 pool.
5. Bob's stake is lost. Alice net is +10 (she lost her 5 YES). Bob net is -10.

## 19. Priorities and Tradeoffs

| ID | Decision | Tradeoff | Rationale and rejected alternatives |
|---|---|---|---|
| D1 | Per-market window, 2 hours to 7 days, larger floor for large pools | More parameters | One fixed window is either too short for big pools or too slow for small ones. Rejected: fixed 24 hours for all markets |
| D2 | Disputes open to anyone with a bond | Bond can stop small disputers | Owner-only correction is a single point of trust. Rejected: owner-only |
| D3 | Owner arbitrates a dispute (no token vote) | Still some trust in the multisig | A token vote needs a token, a community and months of work. Revisit after launch. Rejected: UMA-style vote for v3 |
| D4 | Not upgradeable | Migration needs a new address | Smaller attack surface and an easier audit. Rejected: UUPS proxy |
| D5 | Bond refunded when right, forfeited to a treasury when wrong, no bounty at launch | Weak incentive to dispute | Keeps the contract simple and fee-free. Open: add a bounty funded by an optional fee |
| D6 | Seeded creation is its own function and event | One more entry point | Makes creator liquidity a public, indexable fact. Rejected: infer it from the first bets |
| D7 | Launch caps on pool and stake | Limits growth at first | Bounds the loss of an unknown bug. Caps rise with confidence |

## 20. Testing Strategy and Launch Gates

Testing

- Foundry unit tests for every function and every revert, target 95% branch coverage.
- Fuzz tests for payouts (rounding, last claimant gets the remainder).
- Invariant tests: S3 and S7 above, plus "status only moves forward".
- Fork tests against the real USDC contract on Arc Testnet.
- Slither on every change. Commands: `bun run contracts:build`, `bun run contracts:test`.

Launch gates, in order. None of them can be skipped:

1. All tests and the invariants pass; Slither has no open high findings.
2. At least two weeks on testnet with the resolver service running and alerts on.
3. An independent audit by a firm or a public contest, with every finding fixed or accepted in writing.
4. A bug bounty live before the first real deposit.
5. Legal review for the countries where the app will be offered.
6. Low caps on the first deployment, raised in steps.

## 21. Third-Party Libraries

| Library | Version | Already a dependency | Why | Reviewed |
|---|---|---|---|---|
| OpenZeppelin Contracts | 5.6.1 | Yes | Audited base contracts | Yes, by OpenZeppelin |
| forge-std | repo version | Yes (`lib/forge-std`) | Tests only | N/A |

## 22. Monitoring and Alerting

| Event or metric | Threshold | Severity | Action |
|---|---|---|---|
| `ResultProposed` | Every one | Info | Compare with the two-source check, alert on mismatch |
| `ResultDisputed` | Every one | High | Owner reviews within the arbitration period |
| `Paused` | Every one | High | Incident playbook |
| Owner events | Every one | High | Confirm with the signers |
| Resolver wallet balance | Under 1 USDC | Medium | Top up gas |
| Market past result time with no proposal | 6 hours | Medium | Check the resolver service |

## 23. Cross-Functional Stakeholders

| Stakeholder | Owns |
|---|---|
| Contract author | Code and tests |
| Independent auditor | Security sign-off |
| Operations | Keys, multisig, alerts, playbook |
| Legal | Compliance and terms of use |
| App team | Showing windows, disputes and creator liquidity clearly |
