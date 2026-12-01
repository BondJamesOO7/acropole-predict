// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title ArcanoPredictMarket
/// @notice Permissionless YES/NO markets with USDC stakes and a dispute window.
/// @dev Intended for Arc Testnet USDC at 0x3600000000000000000000000000000000000000.
///      All amounts use the token's smallest units: 1 USDC = 1_000_000 units.
///      The constructor selects the token; use standard, non-rebasing, fee-free USDC.
///      Creators, the resolver and the owner are trusted to report outcomes honestly.
///      Markets without a proposal become refundable three days after resultTime.
contract ArcanoPredictMarket is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Time available to propose a result after the scheduled result time.
    uint256 public constant RESOLUTION_TIMEOUT = 3 days;

    /// @notice Minimum separation between betting close and the scheduled result.
    uint256 public constant MIN_RESULT_DELAY = 2 hours;

    /// @notice Maximum time from market creation to the scheduled result.
    uint256 public constant MAX_RESULT_DELAY = 365 days;

    /// @notice Maximum correction window; zero remains valid for immediate finality.
    uint256 public constant MAX_DISPUTE_WINDOW = 1 days;

    /// @notice The immutable ERC-20 token used for all stakes and payouts.
    IERC20 public immutable usdc;

    /// @notice Account authorized to propose results for any market.
    address public resolver;

    /// @notice Immutable time in seconds during which the owner may correct a proposal.
    uint64 public immutable disputeWindow;

    /// @notice Number of created markets. Market IDs start at zero.
    uint256 public marketCount;

    /// @notice Public market details; timeout refunds do not set resolved to true.
    /// @dev getMarket reports resolved as effective finality, even before an explicit
    ///      finalize transaction. proposed stays true after finality. finalizesAt is
    ///      fixed by the original proposal and is never extended by an override.
    struct Market {
        string question;
        address creator;
        uint64 closeTime;
        uint256 totalYes;
        uint256 totalNo;
        bool resolved;
        bool yesWins;
        uint64 resultTime;
        bool proposed;
        uint256 proposedAt;
        uint256 finalizesAt;
    }

    /// @notice A user's original stakes and whether their payout was claimed.
    struct Position {
        uint256 yesStake;
        uint256 noStake;
        bool claimed;
    }

    /// @dev Initialized at finalization only for non-refundable markets.
    struct PayoutState {
        uint256 remainingPool;
        uint256 remainingWinningStake;
    }

    mapping(uint256 marketId => Market) private _markets;
    mapping(uint256 marketId => mapping(address user => Position)) private _positions;
    mapping(uint256 marketId => PayoutState) private _payoutStates;

    error InvalidToken(address token);
    error InvalidResolver(address suppliedResolver);
    error InvalidDisputeWindow(uint256 suppliedWindow, uint256 maximumWindow);
    error OwnershipRenunciationDisabled(address caller);
    error InvalidCloseTime(address caller, uint256 closeTime, uint256 currentTime);
    error InvalidResultTime(
        address caller,
        uint256 closeTime,
        uint256 resultTime,
        uint256 minimumResultTime,
        uint256 maximumResultTime
    );
    error MarketNotFound(uint256 marketId);
    error BettingClosed(uint256 marketId, address caller, uint256 currentTime, uint256 closeTime);
    error ZeroAmount(uint256 marketId, address caller);
    error UnauthorizedResolver(uint256 marketId, address caller);
    error MarketStillOpen(uint256 marketId, uint256 currentTime, uint256 resultTime);
    error AlreadyResolved(uint256 marketId);
    error ResolutionDeadlinePassed(uint256 marketId, uint256 currentTime, uint256 deadline);
    error ResultNotProposed(uint256 marketId);
    error DisputeWindowClosed(uint256 marketId, address caller, uint256 currentTime, uint256 finalizesAt);
    error MarketNotSettled(uint256 marketId, uint256 currentTime, uint256 requiredDeadline);
    error AlreadyClaimed(uint256 marketId, address caller);
    error NothingToClaim(uint256 marketId, address caller);

    /// @notice A new market was created with its betting and result timestamps.
    event MarketCreated(
        uint256 indexed marketId,
        address indexed creator,
        string question,
        uint64 closeTime,
        uint64 resultTime
    );

    /// @notice A user added a stake to one side of a market.
    event BetPlaced(uint256 indexed marketId, address indexed user, bool isYes, uint256 amount);

    /// @notice A result was proposed and becomes final at finalizesAt.
    event ResultProposed(
        uint256 indexed marketId,
        address indexed proposer,
        bool yesWins,
        uint256 finalizesAt
    );

    /// @notice The owner corrected a proposal without changing its finality deadline.
    event ResultOverridden(
        uint256 indexed marketId,
        address indexed owner,
        bool previousYesWins,
        bool yesWins
    );

    /// @notice A final result was checkpointed; refundable means the winning pool is empty.
    /// @dev Emitted by finalize or the first successful claim after finality, or by
    ///      resolve immediately when disputeWindow is zero. Finality itself is automatic.
    event MarketResolved(uint256 indexed marketId, bool yesWins, bool refundable);

    /// @notice A user received either a winning payout or a refund.
    event Claimed(uint256 indexed marketId, address indexed user, uint256 amount, bool refunded);

    /// @notice The owner changed the global resolver (also emitted at construction).
    event ResolverChanged(address indexed previousResolver, address indexed newResolver);

    /// @param usdcToken The USDC ERC-20 contract (six decimals on Arc Testnet).
    /// @param initialOwner The initial owner, passed to OpenZeppelin Ownable.
    /// @param initialResolver The initial account authorized to resolve any market.
    /// @param disputeWindowSeconds Immutable correction window, at most one day; zero means immediate finality.
    constructor(
        IERC20 usdcToken,
        address initialOwner,
        address initialResolver,
        uint64 disputeWindowSeconds
    ) Ownable(initialOwner) {
        if (address(usdcToken) == address(0) || address(usdcToken).code.length == 0) {
            revert InvalidToken(address(usdcToken));
        }
        if (initialResolver == address(0)) revert InvalidResolver(initialResolver);
        if (disputeWindowSeconds > MAX_DISPUTE_WINDOW) {
            revert InvalidDisputeWindow(disputeWindowSeconds, MAX_DISPUTE_WINDOW);
        }
        usdc = usdcToken;
        resolver = initialResolver;
        disputeWindow = disputeWindowSeconds;
        emit ResolverChanged(address(0), initialResolver);
    }

    /// @notice Ownership can only move through transferOwnership and acceptOwnership.
    function renounceOwnership() public override {
        revert OwnershipRenunciationDisabled(msg.sender);
    }

    /// @notice Change the resolver without changing ownership or existing proposals.
    function setResolver(address newResolver) external onlyOwner {
        if (newResolver == address(0)) revert InvalidResolver(newResolver);
        address previousResolver = resolver;
        resolver = newResolver;
        emit ResolverChanged(previousResolver, newResolver);
    }

    /// @notice Create a market that anyone can bet on until closeTime.
    /// @param question The human-readable YES/NO question.
    /// @param closeTime The future Unix timestamp when betting closes.
    /// @param resultTime Scheduled result, at least two hours after closeTime and
    ///        no more than 365 days after creation.
    /// @return marketId The new market's zero-based ID.
    function createMarket(string calldata question, uint64 closeTime, uint64 resultTime)
        external
        returns (uint256 marketId)
    {
        if (closeTime <= block.timestamp) revert InvalidCloseTime(msg.sender, closeTime, block.timestamp);
        if (
            uint256(resultTime) < uint256(closeTime) + MIN_RESULT_DELAY
                || uint256(resultTime) > block.timestamp + MAX_RESULT_DELAY
        ) revert InvalidResultTime(
            msg.sender,
            closeTime,
            resultTime,
            uint256(closeTime) + MIN_RESULT_DELAY,
            block.timestamp + MAX_RESULT_DELAY
        );

        marketId = marketCount++;
        _markets[marketId] = Market({
            question: question,
            creator: msg.sender,
            closeTime: closeTime,
            totalYes: 0,
            totalNo: 0,
            resolved: false,
            yesWins: false,
            resultTime: resultTime,
            proposed: false,
            proposedAt: 0,
            finalizesAt: 0
        });

        emit MarketCreated(marketId, msg.sender, question, closeTime, resultTime);
    }

    /// @notice Bet USDC on YES or NO. Approve this contract to spend the amount first.
    /// @dev Users may bet repeatedly and may hold stakes on both sides.
    function bet(uint256 marketId, bool isYes, uint256 amount) external nonReentrant {
        Market storage market = _getMarket(marketId);
        if (block.timestamp >= market.closeTime) revert BettingClosed(marketId, msg.sender, block.timestamp, market.closeTime);
        if (amount == 0) revert ZeroAmount(marketId, msg.sender);

        Position storage position = _positions[marketId][msg.sender];
        if (isYes) {
            position.yesStake += amount;
            market.totalYes += amount;
        } else {
            position.noStake += amount;
            market.totalNo += amount;
        }

        usdc.safeTransferFrom(msg.sender, address(this), amount);
        emit BetPlaced(marketId, msg.sender, isYes, amount);
    }

    /// @notice Propose the outcome as the creator, global resolver or owner.
    /// @dev Allowed from resultTime up to, but not including, resultTime + three days.
    ///      A timely proposal prevents timeout refunds, even if its dispute window
    ///      extends beyond that deadline. Only overrideResult can alter a proposal.
    function resolve(uint256 marketId, bool yesWins) external {
        Market storage market = _getMarket(marketId);
        if (msg.sender != market.creator && msg.sender != resolver && msg.sender != owner()) {
            revert UnauthorizedResolver(marketId, msg.sender);
        }
        if (market.proposed) revert AlreadyResolved(marketId);
        if (block.timestamp < market.resultTime) revert MarketStillOpen(marketId, block.timestamp, market.resultTime);
        if (block.timestamp >= uint256(market.resultTime) + RESOLUTION_TIMEOUT) {
            revert ResolutionDeadlinePassed(marketId, block.timestamp, uint256(market.resultTime) + RESOLUTION_TIMEOUT);
        }

        market.proposed = true;
        market.yesWins = yesWins;
        market.proposedAt = block.timestamp;
        market.finalizesAt = block.timestamp + uint256(disputeWindow);
        emit ResultProposed(marketId, msg.sender, yesWins, market.finalizesAt);
        if (disputeWindow == 0) _finalize(marketId, market);
    }

    /// @notice Correct a proposed outcome as the owner before its dispute window ends.
    /// @dev Multiple corrections are allowed within the original window; none restart it.
    function overrideResult(uint256 marketId, bool yesWins) external onlyOwner {
        Market storage market = _getMarket(marketId);
        if (!market.proposed) revert ResultNotProposed(marketId);
        if (block.timestamp >= market.finalizesAt) revert DisputeWindowClosed(marketId, msg.sender, block.timestamp, market.finalizesAt);

        bool previousYesWins = market.yesWins;
        market.yesWins = yesWins;
        emit ResultOverridden(marketId, msg.sender, previousYesWins, yesWins);
    }

    /// @notice Permissionlessly checkpoint an already-final result and emit MarketResolved.
    /// @dev Optional: views and claims recognize finality without this transaction.
    function finalize(uint256 marketId) external {
        Market storage market = _getMarket(marketId);
        if (market.resolved) revert AlreadyResolved(marketId);
        if (!_isFinal(market)) revert MarketNotSettled(
            marketId,
            block.timestamp,
            market.proposed ? market.finalizesAt : uint256(market.resultTime) + RESOLUTION_TIMEOUT
        );
        _finalize(marketId, market);
    }

    /// @notice Claim a winning payout or recover original stakes from a refundable market.
    /// @dev Refunds require no resolver or separate activation transaction.
    ///      Proposed results, including empty winning pools, cannot pay before finality.
    ///      Payout = remaining pool * winning stake / remaining winning stake, rounded down.
    ///      The last winning claimant receives that market's exact remaining pool.
    ///      Claimed state is set before transferring USDC (checks-effects-interactions).
    function claim(uint256 marketId) external nonReentrant {
        Market storage market = _getMarket(marketId);
        Position storage position = _positions[marketId][msg.sender];
        if (position.claimed) revert AlreadyClaimed(marketId, msg.sender);

        bool refundable = _isRefundable(market);
        if (!_isFinal(market) && !refundable) revert MarketNotSettled(
            marketId,
            block.timestamp,
            market.proposed ? market.finalizesAt : uint256(market.resultTime) + RESOLUTION_TIMEOUT
        );
        if (market.proposed && !market.resolved) _finalize(marketId, market);

        uint256 payout = _payout(marketId, market, position, refundable);
        if (payout == 0) revert NothingToClaim(marketId, msg.sender);

        position.claimed = true;
        if (!refundable) {
            PayoutState storage state = _payoutStates[marketId];
            state.remainingPool -= payout;
            state.remainingWinningStake -= market.yesWins ? position.yesStake : position.noStake;
        }
        usdc.safeTransfer(msg.sender, payout);
        emit Claimed(marketId, msg.sender, payout, refundable);
    }

    /// @notice Return all market details. Reverts for an unknown market ID.
    /// @dev resolved reflects effective finality at the current timestamp, without
    ///      requiring finalize. Timeout refunds leave resolved and proposed false.
    function getMarket(uint256 marketId) external view returns (Market memory) {
        Market storage market = _getMarket(marketId);
        Market memory details = market;
        details.resolved = _isFinal(market);
        return details;
    }

    /// @notice Return the user's original YES/NO stakes and claim status.
    function getUserPosition(uint256 marketId, address user)
        external
        view
        returns (uint256 yesStake, uint256 noStake, bool claimed)
    {
        _getMarket(marketId);
        Position storage position = _positions[marketId][user];
        return (position.yesStake, position.noStake, position.claimed);
    }

    /// @notice Return the amount claimable now, or zero if unsettled, claimed, or losing.
    function previewPayout(uint256 marketId, address user) external view returns (uint256) {
        Market storage market = _getMarket(marketId);
        Position storage position = _positions[marketId][user];
        if (position.claimed) return 0;

        bool refundable = _isRefundable(market);
        if (!_isFinal(market) && !refundable) return 0;
        return _payout(marketId, market, position, refundable);
    }

    /// @notice Whether claims return original stakes instead of outcome-based payouts.
    function isRefundable(uint256 marketId) external view returns (bool) {
        return _isRefundable(_getMarket(marketId));
    }

    /// @dev Validate IDs before accessing a market, including market ID zero.
    function _getMarket(uint256 marketId) private view returns (Market storage market) {
        if (marketId >= marketCount) revert MarketNotFound(marketId);
        return _markets[marketId];
    }

    /// @dev Finality is automatic at the exclusive upper boundary of the override window.
    function _isFinal(Market storage market) private view returns (bool) {
        return market.proposed && block.timestamp >= market.finalizesAt;
    }

    /// @dev Called only for a final proposal that has not yet been checkpointed.
    function _finalize(uint256 marketId, Market storage market) private {
        market.resolved = true;
        uint256 winningPool = market.yesWins ? market.totalYes : market.totalNo;
        if (winningPool != 0) {
            _payoutStates[marketId] = PayoutState({
                remainingPool: market.totalYes + market.totalNo,
                remainingWinningStake: winningPool
            });
        }
        emit MarketResolved(marketId, market.yesWins, _isRefundable(market));
    }

    /// @dev Refund mode is permanent: late proposals are forbidden, and pools are fixed.
    ///      An empty proposed winning pool is refundable only after the dispute window.
    function _isRefundable(Market storage market) private view returns (bool) {
        if (market.proposed) {
            return _isFinal(market) && (market.yesWins ? market.totalYes : market.totalNo) == 0;
        }
        return block.timestamp >= uint256(market.resultTime) + RESOLUTION_TIMEOUT;
    }

    /// @dev Use full precision and only this market's remaining payout balance and stake.
    function _payout(uint256 marketId, Market storage market, Position storage position, bool refundable)
        private
        view
        returns (uint256)
    {
        if (refundable) return position.yesStake + position.noStake;

        uint256 winningStake = market.yesWins ? position.yesStake : position.noStake;
        if (winningStake == 0) return 0;
        if (!market.resolved) {
            uint256 winningPool = market.yesWins ? market.totalYes : market.totalNo;
            return Math.mulDiv(winningStake, market.totalYes + market.totalNo, winningPool);
        }
        PayoutState storage state = _payoutStates[marketId];
        return Math.mulDiv(state.remainingPool, winningStake, state.remainingWinningStake);
    }
}
