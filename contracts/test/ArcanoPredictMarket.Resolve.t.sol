// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {ArcanoPredictMarketTestBase} from "./ArcanoPredictMarket.Base.t.sol";

contract ArcanoPredictMarketResolveTest is ArcanoPredictMarketTestBase {
    uint256 internal id;

    function setUp() public override {
        super.setUp();
        id = _create();
        _bet(id, alice, true, 60e6);
        _bet(id, bob, false, 40e6);
    }

    // ───────────── full happy path ─────────────

    function test_HappyPath_CreateBetResolveWaitClaim() public {
        vm.warp(resultT);
        _resolve(id, creator, true);
        assertEq(m.previewPayout(id, alice), 0, "not claimable inside window");
        vm.warp(block.timestamp + WINDOW);
        assertEq(m.previewPayout(id, alice), 100e6);

        vm.expectEmit(true, false, false, true, address(m));
        emit ArcanoPredictMarket.MarketResolved(id, true, false);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.Claimed(id, alice, 100e6, false);
        assertEq(_claim(id, alice), 100e6);

        assertEq(usdc.balanceOf(address(m)), 0);
        (,, bool claimed) = m.getUserPosition(id, alice);
        assertTrue(claimed);
        assertEq(usdc.balanceOf(alice), FUNDS - 60e6 + 100e6);
    }

    function test_HappyPath_NoSideWins() public {
        _settle(id, false);
        assertEq(_claim(id, bob), 100e6);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, alice));
        m.claim(id);
    }

    // ───────────── resolve: who ─────────────

    function test_Resolve_ByCreator() public {
        vm.warp(resultT);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.ResultProposed(id, creator, true, resultT + WINDOW);
        _resolve(id, creator, true);
        ArcanoPredictMarket.Market memory mk = _market(id);
        assertTrue(mk.proposed);
        assertTrue(mk.yesWins);
        assertFalse(mk.resolved, "not final inside window");
        assertEq(mk.proposedAt, resultT);
        assertEq(mk.finalizesAt, resultT + WINDOW);
    }

    function test_Resolve_ByResolver() public {
        vm.warp(resultT);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.ResultProposed(id, resolver, false, resultT + WINDOW);
        _resolve(id, resolver, false);
        assertFalse(_market(id).yesWins);
        assertTrue(_market(id).proposed);
    }

    function test_Resolve_ByOwner() public {
        vm.warp(resultT);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.ResultProposed(id, owner, true, resultT + WINDOW);
        _resolve(id, owner, true);
        assertTrue(_market(id).proposed);
    }

    function test_RevertResolve_Stranger() public {
        vm.warp(resultT);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.UnauthorizedResolver.selector, id, stranger));
        m.resolve(id, true);
    }

    function test_RevertResolve_BettorIsNotAuthorized() public {
        vm.warp(resultT);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.UnauthorizedResolver.selector, id, alice));
        m.resolve(id, true);
    }

    function test_RevertResolve_OtherMarketsCreator() public {
        vm.prank(alice);
        uint256 id2 = m.createMarket("other", closeT, resultT);
        vm.warp(resultT);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.UnauthorizedResolver.selector, id, alice));
        m.resolve(id, true);
        _resolve(id2, alice, true);
    }

    function test_RevertResolve_StrangerAfterTimeoutStillUnauthorized() public {
        vm.warp(resultT + 3 days);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.UnauthorizedResolver.selector, id, stranger));
        m.resolve(id, true);
    }

    // ───────────── resolve: when ─────────────

    function test_RevertResolve_BeforeResultTime() public {
        vm.warp(resultT - 1);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketStillOpen.selector, id, resultT - 1, resultT)
        );
        m.resolve(id, true);
    }

    function test_RevertResolve_DuringBetting() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketStillOpen.selector, id, T0, resultT));
        m.resolve(id, true);
    }

    function test_RevertResolve_BetweenCloseAndResultTime() public {
        vm.warp(closeT + 1 hours);
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketStillOpen.selector, id, closeT + 1 hours, resultT)
        );
        m.resolve(id, true);
    }

    function test_Resolve_LastSecondBeforeTimeout() public {
        vm.warp(resultT + 3 days - 1);
        _resolve(id, creator, true);
        assertTrue(_market(id).proposed);
    }

    function test_RevertResolve_AtTimeout() public {
        vm.warp(resultT + 3 days);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.ResolutionDeadlinePassed.selector, id, resultT + 3 days, resultT + 3 days
            )
        );
        m.resolve(id, true);
    }

    function test_RevertResolve_AfterTimeout() public {
        vm.warp(resultT + 10 days);
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.ResolutionDeadlinePassed.selector, id, resultT + 10 days, resultT + 3 days
            )
        );
        m.resolve(id, true);
    }

    function test_RevertResolve_Twice() public {
        vm.warp(resultT);
        _resolve(id, creator, true);
        vm.prank(creator);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyResolved.selector, id));
        m.resolve(id, false);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyResolved.selector, id));
        m.resolve(id, false);
    }

    function test_RevertResolve_AfterFinality() public {
        _settle(id, true);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyResolved.selector, id));
        m.resolve(id, false);
    }

    // ───────────── dispute window / overrideResult ─────────────

    function test_Override_InsideWindowFlipsResultKeepsDeadline() public {
        vm.warp(resultT);
        _resolve(id, resolver, false);
        uint256 finalizesAt = _market(id).finalizesAt;

        vm.warp(resultT + 1 hours);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.ResultOverridden(id, owner, false, true);
        vm.prank(owner);
        m.overrideResult(id, true);

        ArcanoPredictMarket.Market memory mk = _market(id);
        assertTrue(mk.yesWins);
        assertEq(mk.finalizesAt, finalizesAt, "override must not extend window");
        assertEq(mk.proposedAt, resultT);
        assertFalse(mk.resolved);
    }

    function test_Override_MultipleCorrectionsInsideWindow() public {
        vm.warp(resultT);
        _resolve(id, resolver, false);
        vm.startPrank(owner);
        m.overrideResult(id, true);
        m.overrideResult(id, false);
        m.overrideResult(id, true);
        vm.stopPrank();
        assertTrue(_market(id).yesWins);
    }

    function test_Override_LastSecondOfWindowOk() public {
        vm.warp(resultT);
        _resolve(id, resolver, false);
        vm.warp(resultT + WINDOW - 1);
        vm.prank(owner);
        m.overrideResult(id, true);
        assertTrue(_market(id).yesWins);
    }

    function test_RevertOverride_AtWindowEnd() public {
        vm.warp(resultT);
        _resolve(id, resolver, false);
        vm.warp(resultT + WINDOW);
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.DisputeWindowClosed.selector, id, owner, resultT + WINDOW, resultT + WINDOW
            )
        );
        m.overrideResult(id, true);
        assertFalse(_market(id).yesWins);
    }

    function test_RevertOverride_LongAfterWindow() public {
        _settle(id, false);
        vm.warp(block.timestamp + 30 days);
        vm.prank(owner);
        vm.expectRevert();
        m.overrideResult(id, true);
    }

    function test_RevertOverride_NonOwner() public {
        vm.warp(resultT);
        _resolve(id, resolver, false);
        address[3] memory who = [resolver, creator, stranger];
        for (uint256 i = 0; i < who.length; i++) {
            vm.prank(who[i]);
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, who[i]));
            m.overrideResult(id, true);
        }
    }

    function test_RevertOverride_NotProposed() public {
        vm.warp(resultT);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.ResultNotProposed.selector, id));
        m.overrideResult(id, true);
    }

    function test_Override_ChangesPayoutSide() public {
        vm.warp(resultT);
        _resolve(id, resolver, true); // wrong result
        vm.prank(owner);
        m.overrideResult(id, false); // corrected
        vm.warp(resultT + WINDOW);
        assertEq(m.previewPayout(id, alice), 0);
        assertEq(m.previewPayout(id, bob), 100e6);
        assertEq(_claim(id, bob), 100e6);
    }

    function test_Override_OwnerCanStillResolveOtherMarketAfterOverride() public {
        vm.prank(creator);
        uint256 id2 = m.createMarket("q2", closeT, resultT);
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.prank(owner);
        m.overrideResult(id, false);
        _resolve(id2, owner, true);
        assertTrue(_market(id2).proposed);
    }

    // ───────────── zero dispute window ─────────────

    function _zeroWindowMarket() internal returns (uint256 zid) {
        m = _deployMarket(0);
        zid = _create();
        _bet(zid, alice, true, 60e6);
        _bet(zid, bob, false, 40e6);
    }

    function test_ZeroWindow_ResolveFinalizesImmediately() public {
        uint256 zid = _zeroWindowMarket();
        vm.warp(resultT);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.ResultProposed(zid, resolver, true, resultT);
        vm.expectEmit(true, false, false, true, address(m));
        emit ArcanoPredictMarket.MarketResolved(zid, true, false);
        _resolve(zid, resolver, true);

        ArcanoPredictMarket.Market memory mk = _market(zid);
        assertTrue(mk.resolved);
        assertEq(mk.finalizesAt, resultT);
        assertEq(m.previewPayout(zid, alice), 100e6);
        assertEq(_claim(zid, alice), 100e6);
    }

    function test_ZeroWindow_OverrideAlwaysReverts() public {
        uint256 zid = _zeroWindowMarket();
        vm.warp(resultT);
        _resolve(zid, resolver, true);
        vm.prank(owner);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.DisputeWindowClosed.selector, zid, owner, resultT, resultT)
        );
        m.overrideResult(zid, false);
    }

    function test_ZeroWindow_FinalizeAfterResolveAlreadyResolved() public {
        uint256 zid = _zeroWindowMarket();
        vm.warp(resultT);
        _resolve(zid, resolver, true);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyResolved.selector, zid));
        m.finalize(zid);
    }

    function test_ZeroWindow_EmptyWinningPoolRefundableImmediately() public {
        m = _deployMarket(0);
        uint256 zid = _create();
        _bet(zid, alice, true, 25e6);
        vm.warp(resultT);
        _resolve(zid, resolver, false);
        assertTrue(m.isRefundable(zid));
        assertEq(_claim(zid, alice), 25e6);
    }

    // ───────────── claim before finality ─────────────

    function test_RevertClaim_BeforeResolution() public {
        vm.warp(resultT + 1 hours);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.MarketNotSettled.selector, id, resultT + 1 hours, resultT + 3 days
            )
        );
        m.claim(id);
    }

    function test_RevertClaim_DuringBetting() public {
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketNotSettled.selector, id, T0, resultT + 3 days)
        );
        m.claim(id);
    }

    function test_RevertClaim_InsideDisputeWindow() public {
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.warp(resultT + WINDOW - 1);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.MarketNotSettled.selector, id, resultT + WINDOW - 1, resultT + WINDOW
            )
        );
        m.claim(id);
        assertEq(m.previewPayout(id, alice), 0);
        assertFalse(m.isRefundable(id));
    }

    function test_Claim_ExactlyAtFinality() public {
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.warp(resultT + WINDOW);
        assertEq(_claim(id, alice), 100e6);
    }

    function test_RevertClaim_TimelyProposalBlocksTimeoutRefund() public {
        // proposal one second before the deadline; its window ends after the deadline
        vm.warp(resultT + 3 days - 1);
        _resolve(id, resolver, true);
        vm.warp(resultT + 3 days + 1);
        assertFalse(m.isRefundable(id));
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.MarketNotSettled.selector,
                id,
                resultT + 3 days + 1,
                resultT + 3 days - 1 + WINDOW
            )
        );
        m.claim(id);
    }

    function test_RevertClaim_Double() public {
        _settle(id, true);
        _claim(id, alice);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyClaimed.selector, id, alice));
        m.claim(id);
        assertEq(m.previewPayout(id, alice), 0);
    }

    function test_RevertClaim_LoserNothingToClaim() public {
        _settle(id, true);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, bob));
        m.claim(id);
        (,, bool claimed) = m.getUserPosition(id, bob);
        assertFalse(claimed);
    }

    function test_RevertClaim_StrangerNothingToClaim() public {
        _settle(id, true);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, stranger));
        m.claim(id);
    }

    // ───────────── finalize ─────────────

    function test_RevertFinalize_BeforeFinality() public {
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketNotSettled.selector, id, resultT, resultT + WINDOW)
        );
        m.finalize(id);
    }

    function test_RevertFinalize_NoProposal() public {
        vm.warp(resultT + 1);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.MarketNotSettled.selector, id, resultT + 1, resultT + 3 days)
        );
        m.finalize(id);
    }

    function test_Finalize_PermissionlessEmitsOnceAndGetMarketResolved() public {
        vm.warp(resultT);
        _resolve(id, resolver, true);
        vm.warp(resultT + WINDOW);
        // finality is automatic in views, even before finalize
        assertTrue(_market(id).resolved);
        assertTrue(_market(id).proposed);

        vm.expectEmit(true, false, false, true, address(m));
        emit ArcanoPredictMarket.MarketResolved(id, true, false);
        vm.prank(stranger);
        m.finalize(id);

        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.AlreadyResolved.selector, id));
        m.finalize(id);
        assertTrue(_market(id).proposed, "proposed stays true after finality");
        assertEq(_claim(id, alice), 100e6);
    }

    function test_Finalize_ThenOverrideReverts() public {
        _settle(id, true);
        m.finalize(id);
        vm.prank(owner);
        vm.expectRevert();
        m.overrideResult(id, false);
    }

    function test_Finalize_NoBetsMarketThenClaimNothing() public {
        vm.prank(creator);
        uint256 empty = m.createMarket("empty", closeT, resultT);
        vm.warp(resultT);
        _resolve(empty, creator, true);
        vm.warp(resultT + WINDOW);
        m.finalize(empty);
        assertTrue(m.isRefundable(empty));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, empty, alice));
        m.claim(empty);
    }
}
