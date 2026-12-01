// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ArcPredictionMarket} from "../ArcPredictionMarket.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";

contract PredictionMarketHandler is Test {
    ArcPredictionMarket public market;
    MockERC20 public usdc;
    address[] public actors;
    uint256 public ghostIn;
    uint256 public ghostOut;

    constructor(ArcPredictionMarket m, MockERC20 u) {
        market = m;
        usdc = u;
        for (uint256 i; i < 4; i++) {
            address a = makeAddr(string(abi.encodePacked("actor", vm.toString(i))));
            actors.push(a);
            u.mint(a, type(uint96).max);
            vm.prank(a);
            u.approve(address(m), type(uint256).max);
        }
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function create(uint256 delay) external {
        delay = bound(delay, 1, 5 days);
        market.createMarket("q", uint64(block.timestamp + delay)); // handler is creator/resolver
    }

    function bet(uint256 actorSeed, uint256 marketSeed, bool isYes, uint256 amount) external {
        if (market.marketCount() == 0) return;
        address a = actors[actorSeed % actors.length];
        uint256 id = marketSeed % market.marketCount();
        amount = bound(amount, 1, 1_000_000e6);
        vm.prank(a);
        try market.bet(id, isYes, amount) {
            ghostIn += amount;
        } catch {}
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 0, 2 days));
    }

    function resolve(uint256 marketSeed, bool yesWins) external {
        if (market.marketCount() == 0) return;
        try market.resolve(marketSeed % market.marketCount(), yesWins) {} catch {}
    }

    function claim(uint256 actorSeed, uint256 marketSeed) external {
        if (market.marketCount() == 0) return;
        address a = actors[actorSeed % actors.length];
        uint256 id = marketSeed % market.marketCount();
        uint256 before = usdc.balanceOf(a);
        vm.prank(a);
        try market.claim(id) {
            ghostOut += usdc.balanceOf(a) - before;
        } catch {}
    }
}

/// forge-config: default.invariant.runs = 32
/// forge-config: default.invariant.depth = 100
contract ArcPredictionMarketInvariantTest is Test {
    ArcPredictionMarket internal market;
    MockERC20 internal usdc;
    PredictionMarketHandler internal handler;

    function setUp() public {
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);
        market = new ArcPredictionMarket(IERC20(address(usdc)), makeAddr("owner"));
        handler = new PredictionMarketHandler(market, usdc);
        targetContract(address(handler));
    }

    /// Contract balance is exactly everything deposited minus everything paid out.
    function invariant_BalanceEqualsInMinusOut() public view {
        assertEq(usdc.balanceOf(address(market)), handler.ghostIn() - handler.ghostOut());
    }

    /// Contract balance always covers the sum of all currently claimable payouts.
    function invariant_BalanceCoversAllClaims() public view {
        uint256 owed;
        uint256 n = market.marketCount();
        for (uint256 id; id < n; id++) {
            for (uint256 i; i < handler.actorCount(); i++) {
                owed += market.previewPayout(id, handler.actors(i));
            }
        }
        assertGe(usdc.balanceOf(address(market)), owed);
    }
}
