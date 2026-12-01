// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title ArcPredictionMarket
/// @notice Permissionless YES/NO markets with USDC stakes and creator-led resolution.
/// @dev Intended for Arc Testnet USDC at 0x3600000000000000000000000000000000000000.
///      All amounts use the token's smallest units: 1 USDC = 1_000_000 units.
///      The constructor selects the token; use standard, non-rebasing, fee-free USDC.
///      Creators and the owner are trusted to report outcomes honestly.
///      Unresolved markets automatically become refundable after three days.
contract ArcPredictionMarket is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Time available to resolve a market after betting closes.
    uint256 public constant RESOLUTION_TIMEOUT = 3 days;

    /// @notice The immutable ERC-20 token used for all stakes and payouts.
    IERC20 public immutable usdc;

    /// @notice Number of created markets. Market IDs start at zero.
    uint256 public marketCount;

    /// @notice Public market details; timeout refunds do not set resolved to true.
    struct Market {
        string question;
        address creator;
        uint64 closeTime;
        uint256 totalYes;
        uint256 totalNo;
        bool resolved;
        bool yesWins;
    }

    /// @notice A user's original stakes and whether their payout was claimed.
    struct Position {
        uint256 yesStake;
        uint256 noStake;
        bool claimed;
    }

    mapping(uint256 marketId => Market) private _markets;
    mapping(uint256 marketId => mapping(address user => Position)) private _positions;

    error InvalidToken();
    error InvalidCloseTime();
    error MarketNotFound(uint256 marketId);
    error BettingClosed();
    error ZeroAmount();
    error UnauthorizedResolver();
    error MarketStillOpen();
    error AlreadyResolved();
    error ResolutionDeadlinePassed();
    error MarketNotSettled();
    error AlreadyClaimed();
    error NothingToClaim();

    /// @notice A new market was created, with its creator acting as resolver.
    event MarketCreated(
        uint256 indexed marketId,
        address indexed creator,
        string question,
        uint64 closeTime
    );

    /// @notice A user added a stake to one side of a market.
    event BetPlaced(uint256 indexed marketId, address indexed user, bool isYes, uint256 amount);

    /// @notice An outcome was recorded; refundable is true when the winning pool is empty.
    event MarketResolved(uint256 indexed marketId, bool yesWins, bool refundable);

    /// @notice A user received either a winning payout or a refund.
    event Claimed(uint256 indexed marketId, address indexed user, uint256 amount, bool refunded);

    /// @param usdcToken The USDC ERC-20 contract (six decimals on Arc Testnet).
    /// @param initialOwner The fallback resolver, passed to OpenZeppelin Ownable.
    constructor(IERC20 usdcToken, address initialOwner) Ownable(initialOwner) {
        if (address(usdcToken) == address(0) || address(usdcToken).code.length == 0) {
            revert InvalidToken();
        }
        usdc = usdcToken;
    }

    /// @notice Create a market that anyone can bet on until closeTime.
    /// @param question The human-readable YES/NO question.
    /// @param closeTime The future Unix timestamp when betting closes.
    /// @return marketId The new market's zero-based ID.
    function createMarket(string calldata question, uint64 closeTime)
        external
        returns (uint256 marketId)
    {
        if (closeTime <= block.timestamp) revert InvalidCloseTime();

        marketId = marketCount++;
        _markets[marketId] = Market({
            question: question,
            creator: msg.sender,
            closeTime: closeTime,
            totalYes: 0,
            totalNo: 0,
            resolved: false,
            yesWins: false
        });

        emit MarketCreated(marketId, msg.sender, question, closeTime);
    }

    /// @notice Bet USDC on YES or NO. Approve this contract to spend the amount first.
    /// @dev Users may bet repeatedly and may hold stakes on both sides.
    function bet(uint256 marketId, bool isYes, uint256 amount) external nonReentrant {
        Market storage market = _getMarket(marketId);
        if (block.timestamp >= market.closeTime) revert BettingClosed();
        if (amount == 0) revert ZeroAmount();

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

    /// @notice Record the outcome as the creator or fallback owner.
    /// @dev Resolution is allowed from closeTime up to, but not including, the deadline.
    ///      Once the deadline is reached, refunds cannot be overridden by a late resolver.
    function resolve(uint256 marketId, bool yesWins) external {
        Market storage market = _getMarket(marketId);
        if (msg.sender != market.creator && msg.sender != owner()) revert UnauthorizedResolver();
        if (market.resolved) revert AlreadyResolved();
        if (block.timestamp < market.closeTime) revert MarketStillOpen();
        if (block.timestamp >= uint256(market.closeTime) + RESOLUTION_TIMEOUT) {
            revert ResolutionDeadlinePassed();
        }

        market.resolved = true;
        market.yesWins = yesWins;
        emit MarketResolved(marketId, yesWins, _isRefundable(market));
    }

    /// @notice Claim a winning payout or recover original stakes from a refundable market.
    /// @dev Refunds require no resolver or separate activation transaction.
    ///      Payout = winning stake * total pool / winning pool, rounded down.
    ///      Integer rounding dust stays in the contract; nobody can withdraw it.
    ///      Claimed state is set before transferring USDC (checks-effects-interactions).
    function claim(uint256 marketId) external nonReentrant {
        Market storage market = _getMarket(marketId);
        Position storage position = _positions[marketId][msg.sender];
        if (position.claimed) revert AlreadyClaimed();

        bool refundable = _isRefundable(market);
        if (!market.resolved && !refundable) revert MarketNotSettled();

        uint256 payout = _payout(market, position, refundable);
        if (payout == 0) revert NothingToClaim();

        position.claimed = true;
        usdc.safeTransfer(msg.sender, payout);
        emit Claimed(marketId, msg.sender, payout, refundable);
    }

    /// @notice Return all market details. Reverts for an unknown market ID.
    function getMarket(uint256 marketId) external view returns (Market memory) {
        return _getMarket(marketId);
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
        if (!market.resolved && !refundable) return 0;
        return _payout(market, position, refundable);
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

    /// @dev Refund mode is permanent: late resolution is forbidden, and pools are fixed.
    function _isRefundable(Market storage market) private view returns (bool) {
        if (market.resolved) {
            return (market.yesWins ? market.totalYes : market.totalNo) == 0;
        }
        return block.timestamp >= uint256(market.closeTime) + RESOLUTION_TIMEOUT;
    }

    /// @dev Use full-precision multiplication/division without changing the payout formula.
    function _payout(Market storage market, Position storage position, bool refundable)
        private
        view
        returns (uint256)
    {
        if (refundable) return position.yesStake + position.noStake;

        uint256 winningStake = market.yesWins ? position.yesStake : position.noStake;
        uint256 winningPool = market.yesWins ? market.totalYes : market.totalNo;
        return Math.mulDiv(winningStake, market.totalYes + market.totalNo, winningPool);
    }
}
