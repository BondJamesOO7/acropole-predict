// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ArcPredictionMarketTestBase} from "./ArcPredictionMarket.Base.t.sol";

contract ArcPredictionMarketFuzzTest is ArcPredictionMarketTestBase {
    uint256 internal constant MAX_BET = 1_000_000 * ONE;

    /// Winners' payouts equal floor(stake * pool / winningPool); total paid never exceeds the pool,
    /// and the leftover dust is strictly less than the number of winners.
    function testFuzz_PayoutArithmetic(uint256 a, uint256 b, uint256 c, uint256 d, bool yesWins) public {
        uint256 aY = bound(a, 1, MAX_BET); // alice YES
        uint256 bY = bound(b, 0, MAX_BET); // bob YES
        uint256 cN = bound(c, 0, MAX_BET); // carol NO
        uint256 aN = bound(d, 0, MAX_BET); // alice NO as well

        uint256 id = _create();
        _bet(alice, id, true, aY);
        if (bY > 0) _bet(bob, id, true, bY);
        if (cN > 0) _bet(carol, id, false, cN);
        if (aN > 0) _bet(alice, id, false, aN);

        uint256 pool = aY + bY + cN + aN;
        uint256 winPool = yesWins ? aY + bY : cN + aN;
        _resolve(id, yesWins);

        assertEq(usdc.balanceOf(address(market)), pool);

        uint256 paid;
        uint256 winners;
        address[3] memory users = [alice, bob, carol];
        for (uint256 i; i < 3; i++) {
            uint256 expected = _expected(id, users[i], yesWins, pool, winPool);
            assertEq(market.previewPayout(id, users[i]), expected);
            if (expected == 0) continue;
            winners++;
            assertEq(_claim(users[i], id), expected);
            paid += expected;
        }

        uint256 left = usdc.balanceOf(address(market));
        assertEq(left, pool - paid, "balance accounting");
        if (winPool != 0) assertLt(left, winners == 0 ? 1 : winners, "dust < winners");
        else assertEq(left, 0, "refund returns everything");
    }

    function _expected(uint256 id, address u, bool yesWins, uint256 pool, uint256 winPool)
        internal
        view
        returns (uint256)
    {
        (uint256 y, uint256 n,) = market.getUserPosition(id, u);
        if (winPool == 0) return y + n; // refund path
        return Math.mulDiv(yesWins ? y : n, pool, winPool);
    }

    /// A winner always receives at least their own stake (no loss from winning).
    function testFuzz_WinnerNeverReceivesLessThanStake(uint256 yes, uint256 no, bool yesWins) public {
        yes = bound(yes, 1, MAX_BET);
        no = bound(no, 1, MAX_BET);
        uint256 id = _create();
        _bet(alice, id, true, yes);
        _bet(bob, id, false, no);
        _resolve(id, yesWins);
        address winner = yesWins ? alice : bob;
        uint256 stake = yesWins ? yes : no;
        assertGe(_claim(winner, id), stake);
    }

    /// Sole winner takes the whole pool.
    function testFuzz_SoleWinnerTakesPool(uint256 yes, uint256 no) public {
        yes = bound(yes, 1, MAX_BET);
        no = bound(no, 1, MAX_BET);
        uint256 id = _create();
        _bet(alice, id, true, yes);
        _bet(bob, id, false, no);
        _resolve(id, true);
        assertEq(_claim(alice, id), yes + no);
        assertEq(usdc.balanceOf(address(market)), 0);
    }

    /// Timeout refund returns exactly the original stakes of every participant.
    function testFuzz_TimeoutRefundReturnsStakes(uint256 yes, uint256 no, uint256 extra) public {
        yes = bound(yes, 1, MAX_BET);
        no = bound(no, 1, MAX_BET);
        extra = bound(extra, 0, 365 days);
        uint256 id = _create();
        _bet(alice, id, true, yes);
        _bet(alice, id, false, no);
        _bet(bob, id, true, yes);
        vm.warp(uint256(closeTime) + 3 days + extra);
        assertEq(_claim(alice, id), yes + no);
        assertEq(_claim(bob, id), yes);
        assertEq(usdc.balanceOf(address(market)), 0);
    }

    /// Betting adds exactly the amount to the chosen pool and the contract balance.
    function testFuzz_BetAccounting(uint256 amount, bool isYes) public {
        amount = bound(amount, 1, MAX_BET);
        uint256 id = _create();
        uint256 before = usdc.balanceOf(alice);
        _bet(alice, id, isYes, amount);
        assertEq(before - usdc.balanceOf(alice), amount);
        assertEq(usdc.balanceOf(address(market)), amount);
        assertEq(isYes ? market.getMarket(id).totalYes : market.getMarket(id).totalNo, amount);
    }

    /// Resolve window is exactly [closeTime, closeTime + 3 days).
    function testFuzz_ResolveWindow(uint256 t) public {
        uint256 id = _create();
        t = bound(t, 0, uint256(closeTime) + 10 days);
        vm.warp(t > 0 ? t : 1);
        uint256 ts = block.timestamp;
        vm.prank(creator);
        if (ts < closeTime) {
            vm.expectRevert(bytes4(keccak256("MarketStillOpen()")));
        } else if (ts >= uint256(closeTime) + 3 days) {
            vm.expectRevert(bytes4(keccak256("ResolutionDeadlinePassed()")));
        }
        market.resolve(id, true);
    }
}
