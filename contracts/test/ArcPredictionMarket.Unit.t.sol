// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ArcPredictionMarketTestBase} from "./ArcPredictionMarket.Base.t.sol";
import {ArcPredictionMarket} from "../ArcPredictionMarket.sol";

contract ArcPredictionMarketUnitTest is ArcPredictionMarketTestBase {
    // ---------- constructor ----------
    function test_Constructor_SetsTokenAndOwner() public view {
        assertEq(address(market.usdc()), address(usdc));
        assertEq(market.owner(), owner);
        assertEq(market.marketCount(), 0);
    }

    function test_Constructor_RevertsOnZeroToken() public {
        vm.expectRevert(ArcPredictionMarket.InvalidToken.selector);
        new ArcPredictionMarket(IERC20(address(0)), owner);
    }

    function test_Constructor_RevertsOnNonContractToken() public {
        vm.expectRevert(ArcPredictionMarket.InvalidToken.selector);
        new ArcPredictionMarket(IERC20(makeAddr("eoa")), owner);
    }

    // ---------- createMarket ----------
    function test_CreateMarket_StoresMarket() public {
        uint256 id = _create();
        assertEq(id, 0);
        assertEq(market.marketCount(), 1);
        ArcPredictionMarket.Market memory m = market.getMarket(id);
        assertEq(m.question, "Will it rain?");
        assertEq(m.creator, creator);
        assertEq(m.closeTime, closeTime);
        assertEq(m.totalYes, 0);
        assertEq(m.totalNo, 0);
        assertFalse(m.resolved);
        assertFalse(m.yesWins);
    }

    function test_CreateMarket_IncrementsIds() public {
        assertEq(_create(), 0);
        assertEq(_create(), 1);
        assertEq(market.marketCount(), 2);
    }

    function test_CreateMarket_EmitsEvent() public {
        vm.expectEmit(true, true, false, true, address(market));
        emit MarketCreated(0, creator, "Will it rain?", closeTime);
        _create();
    }

    function test_CreateMarket_RevertsWhenCloseTimeNotFuture() public {
        vm.expectRevert(ArcPredictionMarket.InvalidCloseTime.selector);
        market.createMarket("q", uint64(block.timestamp));
    }

    function test_CreateMarket_RevertsWhenCloseTimePast() public {
        vm.warp(1000);
        vm.expectRevert(ArcPredictionMarket.InvalidCloseTime.selector);
        market.createMarket("q", 999);
    }

    // ---------- bet ----------
    function test_Bet_YesAndNoUpdatePoolsPositionsAndBalance() public {
        uint256 id = _create();
        _bet(alice, id, true, 100 * ONE);
        _bet(bob, id, false, 50 * ONE);
        _bet(alice, id, false, 10 * ONE);
        _bet(alice, id, true, 5 * ONE);

        ArcPredictionMarket.Market memory m = market.getMarket(id);
        assertEq(m.totalYes, 105 * ONE);
        assertEq(m.totalNo, 60 * ONE);
        (uint256 y, uint256 n, bool c) = market.getUserPosition(id, alice);
        assertEq(y, 105 * ONE);
        assertEq(n, 10 * ONE);
        assertFalse(c);
        assertEq(usdc.balanceOf(address(market)), 165 * ONE);
    }

    function test_Bet_EmitsEvent() public {
        uint256 id = _create();
        vm.expectEmit(true, true, false, true, address(market));
        emit BetPlaced(id, alice, true, 7 * ONE);
        _bet(alice, id, true, 7 * ONE);
    }

    function test_Bet_RevertsAtCloseTime() public {
        uint256 id = _create();
        vm.warp(closeTime);
        vm.expectRevert(ArcPredictionMarket.BettingClosed.selector);
        _bet(alice, id, true, ONE);
    }

    function test_Bet_AllowedOneSecondBeforeClose() public {
        uint256 id = _create();
        vm.warp(closeTime - 1);
        _bet(alice, id, true, ONE);
        assertEq(market.getMarket(id).totalYes, ONE);
    }

    function test_Bet_RevertsAfterClose() public {
        uint256 id = _create();
        vm.warp(closeTime + 1 hours);
        vm.expectRevert(ArcPredictionMarket.BettingClosed.selector);
        _bet(alice, id, false, ONE);
    }

    function test_Bet_RevertsOnZeroAmount() public {
        uint256 id = _create();
        vm.expectRevert(ArcPredictionMarket.ZeroAmount.selector);
        _bet(alice, id, true, 0);
    }

    function test_Bet_RevertsOnUnknownMarket() public {
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 0));
        _bet(alice, 0, true, ONE);
    }

    function test_Bet_RevertsWithoutAllowance() public {
        uint256 id = _create();
        address nobody = makeAddr("nobody");
        usdc.mint(nobody, ONE);
        vm.expectRevert();
        _bet(nobody, id, true, ONE);
    }

    // ---------- resolve ----------
    function test_Resolve_ByCreator() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _resolve(id, true);
        ArcPredictionMarket.Market memory m = market.getMarket(id);
        assertTrue(m.resolved);
        assertTrue(m.yesWins);
    }

    function test_Resolve_ByOwner() public {
        uint256 id = _create();
        vm.warp(closeTime);
        vm.prank(owner);
        market.resolve(id, false);
        ArcPredictionMarket.Market memory m = market.getMarket(id);
        assertTrue(m.resolved);
        assertFalse(m.yesWins);
    }

    function test_Resolve_EmitsEvent_NotRefundable() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.warp(closeTime);
        vm.expectEmit(true, false, false, true, address(market));
        emit MarketResolved(id, true, false);
        vm.prank(creator);
        market.resolve(id, true);
    }

    function test_Resolve_EmitsEvent_RefundableWhenWinningPoolEmpty() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.warp(closeTime);
        vm.expectEmit(true, false, false, true, address(market));
        emit MarketResolved(id, false, true);
        vm.prank(creator);
        market.resolve(id, false);
    }

    function test_Resolve_RevertsBeforeClose() public {
        uint256 id = _create();
        vm.warp(closeTime - 1);
        vm.prank(creator);
        vm.expectRevert(ArcPredictionMarket.MarketStillOpen.selector);
        market.resolve(id, true);
    }

    function test_Resolve_RevertsForStranger() public {
        uint256 id = _create();
        vm.warp(closeTime);
        vm.prank(stranger);
        vm.expectRevert(ArcPredictionMarket.UnauthorizedResolver.selector);
        market.resolve(id, true);
    }

    function test_Resolve_RevertsWhenAlreadyResolved() public {
        uint256 id = _create();
        _resolve(id, true);
        vm.prank(owner);
        vm.expectRevert(ArcPredictionMarket.AlreadyResolved.selector);
        market.resolve(id, false);
    }

    function test_Resolve_RevertsAtDeadline() public {
        uint256 id = _create();
        vm.warp(uint256(closeTime) + 3 days);
        vm.prank(creator);
        vm.expectRevert(ArcPredictionMarket.ResolutionDeadlinePassed.selector);
        market.resolve(id, true);
    }

    function test_Resolve_AllowedOneSecondBeforeDeadline() public {
        uint256 id = _create();
        vm.warp(uint256(closeTime) + 3 days - 1);
        vm.prank(creator);
        market.resolve(id, true);
        assertTrue(market.getMarket(id).resolved);
    }

    function test_Resolve_RevertsOnUnknownMarket() public {
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 5));
        market.resolve(5, true);
    }

    // ---------- claim: payouts ----------
    function test_Claim_WinnerGetsProportionalPayout_YesWins() public {
        uint256 id = _create();
        _bet(alice, id, true, 30 * ONE);
        _bet(bob, id, true, 10 * ONE);
        _bet(carol, id, false, 60 * ONE);
        _resolve(id, true);

        // pool 100, winning pool 40
        assertEq(market.previewPayout(id, alice), 75 * ONE);
        assertEq(_claim(alice, id), 75 * ONE);
        assertEq(_claim(bob, id), 25 * ONE);
        assertEq(usdc.balanceOf(address(market)), 0);
    }

    function test_Claim_WinnerGetsProportionalPayout_NoWins() public {
        uint256 id = _create();
        _bet(alice, id, true, 40 * ONE);
        _bet(bob, id, false, 20 * ONE);
        _bet(carol, id, false, 20 * ONE);
        _resolve(id, false);
        // pool 80, winning (NO) pool 40 -> each 20 stake pays 40
        assertEq(_claim(bob, id), 40 * ONE);
        assertEq(_claim(carol, id), 40 * ONE);
    }

    function test_Claim_EmitsEvent() public {
        uint256 id = _create();
        _bet(alice, id, true, 10 * ONE);
        _bet(bob, id, false, 10 * ONE);
        _resolve(id, true);
        vm.expectEmit(true, true, false, true, address(market));
        emit Claimed(id, alice, 20 * ONE, false);
        vm.prank(alice);
        market.claim(id);
    }

    function test_Claim_MarksClaimed() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _resolve(id, true);
        _claim(alice, id);
        (,, bool claimed) = market.getUserPosition(id, alice);
        assertTrue(claimed);
        assertEq(market.previewPayout(id, alice), 0);
    }

    function test_Claim_UserWithBothSidesGetsWinningSharePaidOnce() public {
        uint256 id = _create();
        _bet(alice, id, true, 10 * ONE);
        _bet(alice, id, false, 10 * ONE);
        _bet(bob, id, false, 30 * ONE);
        _resolve(id, false);
        // pool 50, no pool 40; alice no=10 -> 12.5
        assertEq(_claim(alice, id), 12_500_000);
        assertEq(_claim(bob, id), 37_500_000);
    }

    // ---------- claim: reverts ----------
    function test_Claim_RevertsOnDoubleClaim() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _bet(bob, id, false, ONE);
        _resolve(id, true);
        _claim(alice, id);
        vm.prank(alice);
        vm.expectRevert(ArcPredictionMarket.AlreadyClaimed.selector);
        market.claim(id);
    }

    function test_Claim_RevertsWhenNotSettled() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.prank(alice);
        vm.expectRevert(ArcPredictionMarket.MarketNotSettled.selector);
        market.claim(id);
    }

    function test_Claim_RevertsWhenResolvableButUnresolved() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.warp(uint256(closeTime) + 3 days - 1);
        vm.prank(alice);
        vm.expectRevert(ArcPredictionMarket.MarketNotSettled.selector);
        market.claim(id);
    }

    function test_Claim_RevertsForLoser() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _bet(bob, id, false, ONE);
        _resolve(id, true);
        vm.prank(bob);
        vm.expectRevert(ArcPredictionMarket.NothingToClaim.selector);
        market.claim(id);
    }

    function test_Claim_RevertsForNonParticipant() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _resolve(id, true);
        vm.prank(stranger);
        vm.expectRevert(ArcPredictionMarket.NothingToClaim.selector);
        market.claim(id);
    }

    function test_Claim_RevertsOnUnknownMarket() public {
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 3));
        market.claim(3);
    }

    // ---------- refunds ----------
    function test_Refund_UnresolvedAfterTimeout() public {
        uint256 id = _create();
        _bet(alice, id, true, 30 * ONE);
        _bet(alice, id, false, 5 * ONE);
        _bet(bob, id, false, 20 * ONE);
        vm.warp(uint256(closeTime) + 3 days);
        assertTrue(market.isRefundable(id));
        assertEq(market.previewPayout(id, alice), 35 * ONE);

        vm.expectEmit(true, true, false, true, address(market));
        emit Claimed(id, alice, 35 * ONE, true);
        vm.prank(alice);
        market.claim(id);
        assertEq(_claim(bob, id), 20 * ONE);
        assertEq(usdc.balanceOf(address(market)), 0);
    }

    function test_Refund_NotRefundableOneSecondBeforeTimeout() public {
        uint256 id = _create();
        vm.warp(uint256(closeTime) + 3 days - 1);
        assertFalse(market.isRefundable(id));
    }

    function test_Refund_ResolveBlockedAfterTimeout() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.warp(uint256(closeTime) + 3 days + 1);
        vm.prank(creator);
        vm.expectRevert(ArcPredictionMarket.ResolutionDeadlinePassed.selector);
        market.resolve(id, true);
        assertEq(_claim(alice, id), ONE);
    }

    function test_Refund_EmptyWinningPool_ReturnsAllStakes() public {
        uint256 id = _create();
        _bet(alice, id, true, 10 * ONE);
        _bet(bob, id, true, 20 * ONE);
        _resolve(id, false); // nobody bet NO
        assertTrue(market.isRefundable(id));
        assertEq(_claim(alice, id), 10 * ONE);
        assertEq(_claim(bob, id), 20 * ONE);
        assertEq(usdc.balanceOf(address(market)), 0);
    }

    function test_Refund_EmptyWinningPool_EmitsRefundedFlag() public {
        uint256 id = _create();
        _bet(alice, id, false, 10 * ONE);
        _resolve(id, true);
        vm.expectEmit(true, true, false, true, address(market));
        emit Claimed(id, alice, 10 * ONE, true);
        vm.prank(alice);
        market.claim(id);
    }

    function test_Refund_RevertsOnDoubleClaim() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        vm.warp(uint256(closeTime) + 3 days);
        _claim(alice, id);
        vm.prank(alice);
        vm.expectRevert(ArcPredictionMarket.AlreadyClaimed.selector);
        market.claim(id);
    }

    function test_Refund_NoBetsNothingToClaim() public {
        uint256 id = _create();
        vm.warp(uint256(closeTime) + 3 days);
        vm.prank(alice);
        vm.expectRevert(ArcPredictionMarket.NothingToClaim.selector);
        market.claim(id);
    }

    // ---------- views ----------
    function test_Views_RevertOnUnknownMarket() public {
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 0));
        market.getMarket(0);
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 0));
        market.getUserPosition(0, alice);
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 0));
        market.previewPayout(0, alice);
        vm.expectRevert(abi.encodeWithSelector(ArcPredictionMarket.MarketNotFound.selector, 0));
        market.isRefundable(0);
    }

    function test_PreviewPayout_ZeroBeforeSettlement() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        assertEq(market.previewPayout(id, alice), 0);
        assertFalse(market.isRefundable(id));
    }

    function test_PreviewPayout_ZeroForLoser() public {
        uint256 id = _create();
        _bet(alice, id, true, ONE);
        _bet(bob, id, false, ONE);
        _resolve(id, true);
        assertEq(market.previewPayout(id, bob), 0);
    }

    function test_MarketsAreIsolated() public {
        uint256 a = _create();
        uint256 b = _create();
        _bet(alice, a, true, 10 * ONE);
        _bet(bob, a, false, 10 * ONE);
        _bet(alice, b, false, 4 * ONE);
        _resolve(a, true);
        assertEq(_claim(alice, a), 20 * ONE);
        assertEq(usdc.balanceOf(address(market)), 4 * ONE);
        (uint256 y, uint256 n,) = market.getUserPosition(b, alice);
        assertEq(y, 0);
        assertEq(n, 4 * ONE);
    }
}
