// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {ArcanoPredictMarketTestBase} from "./ArcanoPredictMarket.Base.t.sol";

contract ArcanoPredictMarketCoreTest is ArcanoPredictMarketTestBase {
    // ───────────── constructor ─────────────

    function test_Constructor_SetsState() public view {
        assertEq(address(m.usdc()), address(usdc));
        assertEq(m.owner(), owner);
        assertEq(m.pendingOwner(), address(0));
        assertEq(m.resolver(), resolver);
        assertEq(m.disputeWindow(), WINDOW);
        assertEq(m.marketCount(), 0);
        assertEq(m.RESOLUTION_TIMEOUT(), 3 days);
        assertEq(m.MIN_RESULT_DELAY(), 2 hours);
        assertEq(m.MAX_RESULT_DELAY(), 365 days);
        assertEq(m.MAX_DISPUTE_WINDOW(), 1 days);
    }

    function test_Constructor_EmitsResolverChanged() public {
        vm.expectEmit(true, true, false, false);
        emit ArcanoPredictMarket.ResolverChanged(address(0), resolver);
        new ArcanoPredictMarket(IERC20(address(usdc)), owner, resolver, WINDOW);
    }

    function test_Constructor_ZeroWindowValid() public {
        ArcanoPredictMarket x = _deployMarket(0);
        assertEq(x.disputeWindow(), 0);
    }

    function test_Constructor_MaxWindowValid() public {
        ArcanoPredictMarket x = _deployMarket(1 days);
        assertEq(x.disputeWindow(), 1 days);
    }

    function test_RevertConstructor_WindowAboveMax() public {
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidDisputeWindow.selector, 1 days + 1, 1 days));
        new ArcanoPredictMarket(IERC20(address(usdc)), owner, resolver, uint64(1 days + 1));
    }

    function test_RevertConstructor_ZeroToken() public {
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidToken.selector, address(0)));
        new ArcanoPredictMarket(IERC20(address(0)), owner, resolver, WINDOW);
    }

    function test_RevertConstructor_TokenWithoutCode() public {
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidToken.selector, stranger));
        new ArcanoPredictMarket(IERC20(stranger), owner, resolver, WINDOW);
    }

    function test_RevertConstructor_ZeroOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new ArcanoPredictMarket(IERC20(address(usdc)), address(0), resolver, WINDOW);
    }

    function test_RevertConstructor_ZeroResolver() public {
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidResolver.selector, address(0)));
        new ArcanoPredictMarket(IERC20(address(usdc)), owner, address(0), WINDOW);
    }

    // ───────────── setResolver ─────────────

    function test_SetResolver_OwnerChangesAndEmits() public {
        address newResolver = makeAddr("newResolver");
        vm.expectEmit(true, true, false, false, address(m));
        emit ArcanoPredictMarket.ResolverChanged(resolver, newResolver);
        vm.prank(owner);
        m.setResolver(newResolver);
        assertEq(m.resolver(), newResolver);
    }

    function test_RevertSetResolver_NonOwner() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        m.setResolver(stranger);
    }

    function test_RevertSetResolver_ResolverCannotChangeItself() public {
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, resolver));
        m.setResolver(alice);
    }

    function test_RevertSetResolver_ZeroAddress() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidResolver.selector, address(0)));
        m.setResolver(address(0));
    }

    function test_SetResolver_OldLosesNewGainsPower() public {
        uint256 id = _create();
        vm.prank(owner);
        m.setResolver(alice);
        vm.warp(resultT);
        vm.prank(resolver);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.UnauthorizedResolver.selector, id, resolver));
        m.resolve(id, true);
        _resolve(id, alice, true);
        assertTrue(_market(id).proposed);
    }

    // ───────────── Ownable2Step ─────────────

    function test_Ownership_TwoStepTransfer() public {
        vm.expectEmit(true, true, false, false, address(m));
        emit Ownable2Step.OwnershipTransferStarted(owner, alice);
        vm.prank(owner);
        m.transferOwnership(alice);
        assertEq(m.owner(), owner, "owner unchanged until accept");
        assertEq(m.pendingOwner(), alice);

        vm.expectEmit(true, true, false, false, address(m));
        emit Ownable.OwnershipTransferred(owner, alice);
        vm.prank(alice);
        m.acceptOwnership();
        assertEq(m.owner(), alice);
        assertEq(m.pendingOwner(), address(0));
    }

    function test_RevertOwnership_TransferByNonOwner() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        m.transferOwnership(stranger);
    }

    function test_RevertOwnership_AcceptByWrongAccount() public {
        vm.prank(owner);
        m.transferOwnership(alice);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        m.acceptOwnership();
        assertEq(m.owner(), owner);
    }

    function test_RevertOwnership_AcceptWithoutPending() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        m.acceptOwnership();
    }

    function test_Ownership_PowersMoveToNewOwner() public {
        vm.prank(owner);
        m.transferOwnership(alice);
        // before accept, old owner still has power
        vm.prank(owner);
        m.setResolver(bob);
        vm.prank(alice);
        m.acceptOwnership();

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, owner));
        m.setResolver(carol);
        vm.prank(alice);
        m.setResolver(carol);
        assertEq(m.resolver(), carol);
    }

    function test_RevertRenounceOwnership_ByOwner() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.OwnershipRenunciationDisabled.selector, owner));
        m.renounceOwnership();
        assertEq(m.owner(), owner);
    }

    function test_RevertRenounceOwnership_ByStranger() public {
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.OwnershipRenunciationDisabled.selector, stranger));
        m.renounceOwnership();
    }

    function test_RevertRenounceOwnership_AfterTransfer() public {
        vm.prank(owner);
        m.transferOwnership(alice);
        vm.prank(alice);
        m.acceptOwnership();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.OwnershipRenunciationDisabled.selector, alice));
        m.renounceOwnership();
        assertEq(m.owner(), alice);
    }

    // ───────────── createMarket ─────────────

    function test_CreateMarket_StoresFieldsAndEmits() public {
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.MarketCreated(0, creator, "Will it happen?", closeT, resultT);
        uint256 id = _create();
        assertEq(id, 0);
        assertEq(m.marketCount(), 1);

        ArcanoPredictMarket.Market memory mk = _market(id);
        assertEq(mk.question, "Will it happen?");
        assertEq(mk.creator, creator);
        assertEq(mk.closeTime, closeT);
        assertEq(mk.resultTime, resultT);
        assertEq(mk.totalYes, 0);
        assertEq(mk.totalNo, 0);
        assertFalse(mk.resolved);
        assertFalse(mk.proposed);
        assertEq(mk.finalizesAt, 0);
    }

    function test_CreateMarket_IdsIncrement() public {
        assertEq(_create(), 0);
        assertEq(_create(), 1);
        assertEq(_create(), 2);
        assertEq(m.marketCount(), 3);
    }

    function test_CreateMarket_ResultExactlyMinDelayOk() public {
        vm.prank(creator);
        uint256 id = m.createMarket("q", closeT, closeT + 2 hours);
        assertEq(_market(id).resultTime, closeT + 2 hours);
    }

    function test_CreateMarket_ResultExactlyMaxHorizonOk() public {
        vm.prank(creator);
        uint256 id = m.createMarket("q", closeT, uint64(block.timestamp + 365 days));
        assertEq(_market(id).resultTime, block.timestamp + 365 days);
    }

    function test_RevertCreateMarket_CloseTimeNow() public {
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.InvalidCloseTime.selector, creator, block.timestamp, block.timestamp
            )
        );
        m.createMarket("q", uint64(block.timestamp), resultT);
    }

    function test_RevertCreateMarket_CloseTimePast() public {
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.InvalidCloseTime.selector, creator, block.timestamp - 1, block.timestamp
            )
        );
        m.createMarket("q", uint64(block.timestamp - 1), resultT);
    }

    function test_RevertCreateMarket_ResultOneSecondBelowBuffer() public {
        uint64 badResult = closeT + 2 hours - 1;
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.InvalidResultTime.selector,
                creator,
                closeT,
                badResult,
                uint256(closeT) + 2 hours,
                block.timestamp + 365 days
            )
        );
        m.createMarket("q", closeT, badResult);
    }

    function test_RevertCreateMarket_ResultEqualsClose() public {
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.InvalidResultTime.selector,
                creator,
                closeT,
                closeT,
                uint256(closeT) + 2 hours,
                block.timestamp + 365 days
            )
        );
        m.createMarket("q", closeT, closeT);
    }

    function test_RevertCreateMarket_ResultBeforeClose() public {
        vm.prank(creator);
        vm.expectRevert();
        m.createMarket("q", closeT, closeT - 1);
    }

    function test_RevertCreateMarket_ResultZero() public {
        vm.prank(creator);
        vm.expectRevert();
        m.createMarket("q", closeT, 0);
    }

    function test_RevertCreateMarket_ResultBeyondHorizon() public {
        uint64 badResult = uint64(block.timestamp + 365 days + 1);
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                ArcanoPredictMarket.InvalidResultTime.selector,
                creator,
                closeT,
                badResult,
                uint256(closeT) + 2 hours,
                block.timestamp + 365 days
            )
        );
        m.createMarket("q", closeT, badResult);
    }

    function test_RevertCreateMarket_CloseTooLateForBuffer() public {
        // close at horizon: result must be >= close + 2h which exceeds the 365d horizon
        uint64 lateClose = uint64(block.timestamp + 365 days);
        vm.prank(creator);
        vm.expectRevert();
        m.createMarket("q", lateClose, lateClose);
        vm.prank(creator);
        vm.expectRevert();
        m.createMarket("q", lateClose, lateClose + 2 hours);
    }

    function test_HorizonMeasuredFromCreationTime() public {
        vm.warp(T0 + 100 days);
        // old horizon (T0 + 365d) is fine, but T0 + 365d + 1 day is within the new horizon
        vm.prank(creator);
        m.createMarket("q", uint64(block.timestamp + 1 days), uint64(T0 + 365 days + 1 days));
    }

    // ───────────── bet ─────────────

    function test_Bet_YesAndNoUpdateState() public {
        uint256 id = _create();
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.BetPlaced(id, alice, true, 100e6);
        _bet(id, alice, true, 100e6);
        vm.expectEmit(true, true, false, true, address(m));
        emit ArcanoPredictMarket.BetPlaced(id, bob, false, 40e6);
        _bet(id, bob, false, 40e6);

        ArcanoPredictMarket.Market memory mk = _market(id);
        assertEq(mk.totalYes, 100e6);
        assertEq(mk.totalNo, 40e6);
        (uint256 y, uint256 n, bool c) = m.getUserPosition(id, alice);
        assertEq(y, 100e6);
        assertEq(n, 0);
        assertFalse(c);
        (y, n, c) = m.getUserPosition(id, bob);
        assertEq(y, 0);
        assertEq(n, 40e6);
        assertEq(usdc.balanceOf(address(m)), 140e6);
        assertEq(usdc.balanceOf(alice), FUNDS - 100e6);
    }

    function test_Bet_BothSidesAndRepeatedAccumulate() public {
        uint256 id = _create();
        _bet(id, alice, true, 10e6);
        _bet(id, alice, true, 5e6);
        _bet(id, alice, false, 7e6);
        (uint256 y, uint256 n,) = m.getUserPosition(id, alice);
        assertEq(y, 15e6);
        assertEq(n, 7e6);
        assertEq(_market(id).totalYes, 15e6);
        assertEq(_market(id).totalNo, 7e6);
    }

    function test_Bet_LastSecondBeforeCloseOk() public {
        uint256 id = _create();
        vm.warp(closeT - 1);
        _bet(id, alice, true, 1);
        assertEq(_market(id).totalYes, 1);
    }

    function test_RevertBet_AtCloseTime() public {
        uint256 id = _create();
        vm.warp(closeT);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.BettingClosed.selector, id, alice, closeT, closeT)
        );
        m.bet(id, true, 1e6);
    }

    function test_RevertBet_AfterCloseTime() public {
        uint256 id = _create();
        vm.warp(resultT + 10);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(ArcanoPredictMarket.BettingClosed.selector, id, alice, resultT + 10, closeT)
        );
        m.bet(id, false, 1e6);
    }

    function test_RevertBet_ZeroAmount() public {
        uint256 id = _create();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.ZeroAmount.selector, id, alice));
        m.bet(id, true, 0);
    }

    function test_RevertBet_UnknownMarket() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 0));
        m.bet(0, true, 1e6);
        _create();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 1));
        m.bet(1, true, 1e6);
    }

    function test_RevertBet_NoAllowance() public {
        uint256 id = _create();
        address nobody = makeAddr("nobody");
        usdc.mint(nobody, 10e6);
        vm.prank(nobody);
        vm.expectRevert();
        m.bet(id, true, 1e6);
    }

    function test_RevertBet_InsufficientBalance() public {
        uint256 id = _create();
        vm.prank(alice);
        vm.expectRevert();
        m.bet(id, true, FUNDS + 1);
    }

    // ───────────── views on unknown markets ─────────────

    function test_RevertViews_UnknownMarket() public {
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 0));
        m.getMarket(0);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 0));
        m.getUserPosition(0, alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 0));
        m.previewPayout(0, alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 0));
        m.isRefundable(0);
    }

    function test_RevertClaimResolveOverrideFinalize_UnknownMarket() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 3));
        m.claim(3);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 3));
        m.resolve(3, true);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 3));
        m.overrideResult(3, true);
        vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.MarketNotFound.selector, 3));
        m.finalize(3);
    }
}
