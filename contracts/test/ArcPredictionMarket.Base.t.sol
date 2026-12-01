// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ArcPredictionMarket} from "../ArcPredictionMarket.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";

abstract contract ArcPredictionMarketTestBase is Test {
    ArcPredictionMarket internal market;
    MockERC20 internal usdc;

    address internal owner = makeAddr("owner");
    address internal creator = makeAddr("creator");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal stranger = makeAddr("stranger");

    uint256 internal constant ONE = 1e6;
    uint64 internal closeTime;

    event MarketCreated(uint256 indexed marketId, address indexed creator, string question, uint64 closeTime);
    event BetPlaced(uint256 indexed marketId, address indexed user, bool isYes, uint256 amount);
    event MarketResolved(uint256 indexed marketId, bool yesWins, bool refundable);
    event Claimed(uint256 indexed marketId, address indexed user, uint256 amount, bool refunded);

    function setUp() public virtual {
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);
        market = new ArcPredictionMarket(IERC20(address(usdc)), owner);
        closeTime = uint64(block.timestamp + 1 days);

        address[4] memory users = [alice, bob, carol, stranger];
        for (uint256 i; i < users.length; i++) {
            usdc.mint(users[i], 1_000_000_000 * ONE);
            vm.prank(users[i]);
            usdc.approve(address(market), type(uint256).max);
        }
    }

    function _create() internal returns (uint256 id) {
        vm.prank(creator);
        id = market.createMarket("Will it rain?", closeTime);
    }

    function _bet(address who, uint256 id, bool isYes, uint256 amount) internal {
        vm.prank(who);
        market.bet(id, isYes, amount);
    }

    function _claim(address who, uint256 id) internal returns (uint256 received) {
        uint256 before = usdc.balanceOf(who);
        vm.prank(who);
        market.claim(id);
        received = usdc.balanceOf(who) - before;
    }

    function _resolve(uint256 id, bool yesWins) internal {
        vm.warp(closeTime);
        vm.prank(creator);
        market.resolve(id, yesWins);
    }
}
