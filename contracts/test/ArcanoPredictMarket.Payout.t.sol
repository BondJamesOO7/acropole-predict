// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {ArcanoPredictMarketTestBase} from "./ArcanoPredictMarket.Base.t.sol";

contract ArcanoPredictMarketPayoutTest is ArcanoPredictMarketTestBase {
    // ───────────── refunds: unresolved after timeout ─────────────

    function test_Refund_UnresolvedAfterTimeout() public {
        uint256 id = _create();
        _bet(id, alice, true, 30e6);
        _bet(id, alice, false, 5e6);
        _bet(id, bob, false, 20e6);

        vm.warp(resultT + 3 days - 1);
        assertFalse(m.isRefundable(id));
        assertEq(m.previewPayout(id, alice), 0);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.MarketNotSettled.selector, id, resultT + 3 days - 1, resultT + 3 days
            )
        );
        m.claim(id);

        vm.warp(resultT + 3 days);
        assertTrue(m.isRefundable(id));
        assertEq(m.previewPayout(id, alice), 35e6);
        assertEq(m.previewPayout(id, bob), 20e6);

        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.Claimed(id, alice, 35e6, true);
        assertEq(_claim(id, alice), 35e6);
        assertEq(_claim(id, bob), 20e6);
        assertEq(usdc.balanceOf(address(m)), 0);
        assertEq(usdc.balanceOf(alice), FUNDS);
        assertEq(usdc.balanceOf(bob), FUNDS);
    }

    function test_Refund_TimeoutLeavesResolvedAndProposedFalse() public {
        uint256 id = _create();
        _bet(id, alice, true, 1e6);
        vm.warp(resultT + 3 days);
        ArcanoPredictMarket.Market memory mk = _market(id);
        assertFalse(mk.resolved);
        assertFalse(mk.proposed);
        _claim(id, alice);
        // still cannot be resolved or finalized afterwards
        vm.prank(owner);
        vm.expectRevert();
        m.resolve(id, true);
        vm.expectRevert();
        m.finalize(id);
    }

    function test_Refund_TimeoutDoubleClaimAndNoStake() public {
        uint256 id = _create();
        _bet(id, alice, true, 1e6);
        vm.warp(resultT + 3 days);
        _claim(id, alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyClaimed.selector, id, alice));
        m.claim(id);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, stranger));
        m.claim(id);
    }

    // ───────────── refunds: empty winning pool ─────────────

    function test_Refund_EmptyWinningPoolAfterFinality() public {
        uint256 id = _create();
        _bet(id, alice, true, 70e6);
        _bet(id, bob, true, 30e6);
        vm.warp(resultT);
        _resolve(id, resolver, false); // nobody bet NO

        // inside window: nothing claimable, not yet refundable
        assertFalse(m.isRefundable(id));
        assertEq(m.previewPayout(id, alice), 0);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketNotSettled.selector, id, resultT, resultT + WINDOW)
        );
        m.claim(id);

        vm.warp(resultT + WINDOW);
        assertTrue(m.isRefundable(id));
        assertEq(m.previewPayout(id, alice), 70e6);

        vm.expectEmit(true, false, false, true, address(m));
        emit ArcanoPredictMarket.MarketResolved(id, false, true);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.Claimed(id, alice, 70e6, true);
        assertEq(_claim(id, alice), 70e6);
        assertEq(_claim(id, bob), 30e6);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Refund_OverrideIntoEmptyPoolBecomesRefund() public {
        uint256 id = _create();
        _bet(id, alice, true, 10e6);
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.prank(owner);
        m.overrideResult(id, false); // NO has no stakes
        vm.warp(resultT + WINDOW);
        assertTrue(m.isRefundable(id));
        assertEq(_claim(id, alice), 10e6);
    }

    function test_Refund_OverrideOutOfEmptyPoolBecomesPayout() public {
        uint256 id = _create();
        _bet(id, alice, true, 10e6);
        _bet(id, bob, false, 10e6);
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.prank(owner);
        m.overrideResult(id, false);
        vm.warp(resultT + WINDOW);
        assertFalse(m.isRefundable(id));
        assertEq(m.previewPayout(id, alice), 0);
        assertEq(_claim(id, bob), 20e6);
    }

    function test_Refund_BothSidedBettorGetsBothStakesBackOnEmptyPool() public {
        uint256 id = _create();
        _bet(id, alice, true, 9e6);
        vm.warp(resultT);
        _resolve(id, resolver, false);
        vm.warp(resultT + WINDOW);
        assertEq(_claim(id, alice), 9e6);
    }

    function test_Refund_NoBetsAtAllHasNothingToClaim() public {
        uint256 id = _create();
        vm.warp(resultT + 3 days);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, alice));
        m.claim(id);
    }

    // ───────────── exact accounting ─────────────

    function test_Payout_LastWinnerGetsRemainder() public {
        uint256 id = _create();
        _bet(id, alice, true, 1); // winners 1 + 2 = 3 units
        _bet(id, bob, true, 2);
        _bet(id, carol, false, 4); // pool = 7
        _settle(id, true);

        // alice: floor(7 * 1 / 3) = 2; remaining pool 5, stake 2 -> bob gets all 5
        assertEq(m.previewPayout(id, alice), 2);
        assertEq(_claim(id, alice), 2);
        assertEq(m.previewPayout(id, bob), 5);
        assertEq(_claim(id, bob), 5);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_OrderChangesDustHolderButConservesPool() public {
        uint256 id = _create();
        _bet(id, alice, true, 1);
        _bet(id, bob, true, 2);
        _bet(id, carol, false, 4);
        _settle(id, true);

        // bob first: floor(7*2/3) = 4; then alice gets the last 3
        assertEq(_claim(id, bob), 4);
        assertEq(m.previewPayout(id, alice), 3);
        assertEq(_claim(id, alice), 3);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_ThreeWinnersDustGoesToLast() public {
        uint256 id = _create();
        _bet(id, alice, true, 1);
        _bet(id, bob, true, 1);
        _bet(id, carol, true, 1);
        _bet(id, stranger, false, 1); // pool 4, winners 3
        _settle(id, true);
        assertEq(_claim(id, alice), 1); // floor(4/3)
        assertEq(_claim(id, bob), 1); // floor(3/2)
        assertEq(_claim(id, carol), 2); // remainder
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_WinnerWithBothSidesIsPaidOnWinningStakeOnly() public {
        uint256 id = _create();
        _bet(id, alice, true, 10e6);
        _bet(id, alice, false, 30e6);
        _bet(id, bob, true, 10e6);
        _bet(id, carol, false, 20e6); // pool 70, YES pool 20
        _settle(id, true);
        assertEq(_claim(id, alice), 35e6);
        assertEq(_claim(id, bob), 35e6);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, carol));
        m.claim(id);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_SoleWinnerTakesEntirePool() public {
        uint256 id = _create();
        _bet(id, alice, true, 3e6);
        _bet(id, bob, false, 7e6);
        _bet(id, carol, false, 11e6);
        _settle(id, true);
        assertEq(_claim(id, alice), 21e6);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_PreviewEqualsClaimForEveryWinner() public {
        uint256 id = _create();
        _bet(id, alice, true, 13);
        _bet(id, bob, true, 29);
        _bet(id, carol, true, 31);
        _bet(id, stranger, false, 101);
        _settle(id, true);
        address[3] memory w = [bob, carol, alice];
        for (uint256 i = 0; i < w.length; i++) {
            uint256 pv = m.previewPayout(id, w[i]);
            assertEq(_claim(id, w[i]), pv);
            assertEq(m.previewPayout(id, w[i]), 0, "zero after claim");
        }
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_MarketsNeverConsumeEachOthersFunds() public {
        uint256 a = _create();
        uint256 b = _create();
        _bet(a, alice, true, 1);
        _bet(a, bob, true, 2);
        _bet(a, carol, false, 4); // A pool 7 with rounding dust
        _bet(b, alice, true, 50e6);
        _bet(b, bob, false, 25e6); // B pool 75e6
        vm.warp(resultT);
        _resolve(a, resolver, true);
        _resolve(b, resolver, true);
        vm.warp(resultT + WINDOW);

        assertEq(usdc.balanceOf(address(m)), 7 + 75e6);
        // A fully paid out (all winners)
        _claim(a, bob);
        _claim(a, alice);
        assertEq(usdc.balanceOf(address(m)), 75e6, "B funds untouched by A payouts");
        // alice has stakes in both; claiming B pays B's pool only
        assertEq(_claim(b, alice), 75e6);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_RefundMarketDoesNotTouchOtherMarket() public {
        uint256 a = _create();
        uint256 b = _create();
        _bet(a, alice, true, 10e6);
        _bet(b, alice, true, 10e6);
        _bet(b, bob, false, 10e6);
        vm.warp(resultT);
        _resolve(a, resolver, false); // A: empty winning pool -> refund
        _resolve(b, resolver, true);
        vm.warp(resultT + WINDOW);
        assertEq(_claim(a, alice), 10e6);
        assertEq(usdc.balanceOf(address(m)), 20e6, "only B's pool remains");
        assertEq(_claim(b, alice), 20e6);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_MixedTimeoutAndResolvedMarkets() public {
        uint256 a = _create(); // never resolved -> refund
        uint256 b = _create();
        _bet(a, alice, true, 4e6);
        _bet(a, bob, false, 6e6);
        _bet(b, alice, false, 8e6);
        _bet(b, bob, true, 2e6);
        vm.warp(resultT);
        _resolve(b, creator, false);
        vm.warp(resultT + 3 days);
        assertEq(_claim(b, alice), 10e6);
        assertEq(usdc.balanceOf(address(m)), 10e6);
        assertEq(_claim(a, alice), 4e6);
        assertEq(_claim(a, bob), 6e6);
        assertEq(usdc.balanceOf(address(m)), 0);
    }

    function test_Payout_NoFeeAllUsersNetZeroSum() public {
        uint256 id = _create();
        _bet(id, alice, true, 40e6);
        _bet(id, bob, false, 40e6);
        _bet(id, carol, true, 20e6);
        _settle(id, false);
        _claim(id, bob);
        assertEq(usdc.balanceOf(alice) + usdc.balanceOf(bob) + usdc.balanceOf(carol), 3 * FUNDS);
    }
}
