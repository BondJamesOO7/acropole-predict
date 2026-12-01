// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {ArcanoPredictMarketTestBase} from "./ArcanoPredictMarket.Base.t.sol";

contract ArcanoPredictMarketFuzzTest is ArcanoPredictMarketTestBase {
    uint256 internal constant MAX_STAKE = 2e11; // 2 sides x 2 markets <= 8e11 < FUNDS (1e12)

    function _actors() internal view returns (address[4] memory a) {
        a = [alice, bob, carol, stranger];
    }

    /// @dev Places fuzzed YES/NO stakes for four actors; returns pools.
    function _seed(uint256 id, uint256[4] memory ys, uint256[4] memory ns)
        internal
        returns (uint256 totalYes, uint256 totalNo)
    {
        address[4] memory a = _actors();
        for (uint256 i = 0; i < 4; i++) {
            ys[i] = bound(ys[i], 0, MAX_STAKE);
            ns[i] = bound(ns[i], 0, MAX_STAKE);
            if (ys[i] > 0) _bet(id, a[i], true, ys[i]);
            if (ns[i] > 0) _bet(id, a[i], false, ns[i]);
            totalYes += ys[i];
            totalNo += ns[i];
        }
    }

    function testFuzz_PayoutsConserveAndMatchPreview(
        uint256[4] memory ys,
        uint256[4] memory ns,
        bool yesWins,
        uint256 startIdx
    ) public {
        uint256 id = _create();
        (uint256 totalYes, uint256 totalNo) = _seed(id, ys, ns);
        _settle(id, yesWins);

        address[4] memory a = _actors();
        uint256 winPool = yesWins ? totalYes : totalNo;
        uint256 paid;
        startIdx = startIdx % 4;
        for (uint256 k = 0; k < 4; k++) {
            address u = a[(k + startIdx) % 4];
            (uint256 y, uint256 n,) = m.getUserPosition(id, u);
            uint256 expectedClaimable = winPool == 0 ? y + n : (yesWins ? y : n);
            uint256 pv = m.previewPayout(id, u);
            if (expectedClaimable == 0) {
                assertEq(pv, 0);
                vm.prank(u);
                vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.NothingToClaim.selector, id, u));
                m.claim(id);
                continue;
            }
            assertGt(pv, 0);
            uint256 got = _claim(id, u);
            assertEq(got, pv, "preview == claim");
            if (winPool == 0) assertEq(got, y + n, "refund returns stakes");
            paid += got;
        }
        assertEq(paid, totalYes + totalNo, "all deposits are paid out");
        assertEq(usdc.balanceOf(address(m)), 0, "balance returns to zero");
    }

    function testFuzz_PayoutNeverExceedsPoolOrBelowStake(uint256[4] memory ys, uint256[4] memory ns, bool yesWins)
        public
    {
        uint256 id = _create();
        (uint256 totalYes, uint256 totalNo) = _seed(id, ys, ns);
        _settle(id, yesWins);
        address[4] memory a = _actors();
        uint256 pool = totalYes + totalNo;
        for (uint256 i = 0; i < 4; i++) {
            uint256 pv = m.previewPayout(id, a[i]);
            assertLe(pv, pool);
            (uint256 y, uint256 n,) = m.getUserPosition(id, a[i]);
            uint256 stake = yesWins ? y : n;
            // a winner never gets back less than the winning stake (no fee, pool >= winning pool)
            if (pv != 0 && (yesWins ? totalYes : totalNo) != 0) assertGe(pv, stake);
        }
    }

    function testFuzz_TwoMarketsIsolated(
        uint256[4] memory ys1,
        uint256[4] memory ns1,
        uint256[4] memory ys2,
        uint256[4] memory ns2,
        bool yes1,
        bool yes2
    ) public {
        uint256 a = _create();
        uint256 b = _create();
        (uint256 y1, uint256 n1) = _seed(a, ys1, ns1);
        (uint256 y2, uint256 n2) = _seed(b, ys2, ns2);
        vm.warp(resultT);
        _resolve(a, resolver, yes1);
        _resolve(b, resolver, yes2);
        vm.warp(resultT + WINDOW);

        address[4] memory ac = _actors();
        // drain market A completely
        for (uint256 i = 0; i < 4; i++) {
            if (m.previewPayout(a, ac[i]) > 0) _claim(a, ac[i]);
        }
        assertEq(usdc.balanceOf(address(m)), y2 + n2, "market B funds untouched by A claims");
        for (uint256 i = 0; i < 4; i++) {
            if (m.previewPayout(b, ac[i]) > 0) _claim(b, ac[i]);
        }
        assertEq(usdc.balanceOf(address(m)), 0);
        assertEq(usdc.balanceOf(alice) + usdc.balanceOf(bob) + usdc.balanceOf(carol) + usdc.balanceOf(stranger), 4 * FUNDS);
        assertGe(y1 + n1 + y2 + n2, 0);
    }

    function testFuzz_CreateMarketBounds(uint64 closeTime, uint64 resultTime) public {
        uint256 nowTs = block.timestamp;
        bool closeOk = closeTime > nowTs;
        bool resultOk = uint256(resultTime) >= uint256(closeTime) + 2 hours && uint256(resultTime) <= nowTs + 365 days;
        vm.prank(creator);
        if (!closeOk || !resultOk) {
            vm.expectRevert();
            m.createMarket("q", closeTime, resultTime);
        } else {
            uint256 id = m.createMarket("q", closeTime, resultTime);
            assertEq(_market(id).closeTime, closeTime);
            assertEq(_market(id).resultTime, resultTime);
        }
    }

    function testFuzz_ResolveTimingWindow(uint256 offset) public {
        uint256 id = _create();
        offset = bound(offset, 0, 10 days);
        uint256 ts = resultT - 1 days + offset; // spans before resultTime through past timeout
        vm.warp(ts);
        vm.prank(creator);
        bool inRange = ts >= resultT && ts < uint256(resultT) + 3 days;
        if (!inRange) vm.expectRevert();
        m.resolve(id, true);
        assertEq(_market(id).proposed, inRange);
    }

    function testFuzz_OverrideOnlyInsideWindow(uint256 dt, uint64 window) public {
        window = uint64(bound(window, 0, 1 days));
        m = _deployMarket(window);
        uint256 id = _create();
        _bet(id, alice, true, 1e6);
        _bet(id, bob, false, 1e6);
        vm.warp(resultT);
        _resolve(id, resolver, true);
        dt = bound(dt, 0, 2 days);
        vm.warp(resultT + dt);
        vm.prank(owner);
        if (dt >= window) vm.expectRevert();
        m.overrideResult(id, false);
        assertEq(_market(id).yesWins, dt >= window);
        // finality is exactly at proposal + window
        assertEq(_market(id).resolved, dt >= window);
        assertEq(_market(id).finalizesAt, resultT + window);
    }

    function testFuzz_ClaimOnlyAfterFinality(uint256 dt) public {
        uint256 id = _create();
        _bet(id, alice, true, 5e6);
        _bet(id, bob, false, 5e6);
        vm.warp(resultT);
        _resolve(id, resolver, true);
        dt = bound(dt, 0, 1 days);
        vm.warp(resultT + dt);
        vm.prank(alice);
        if (dt < WINDOW) {
            vm.expectRevert();
            m.claim(id);
            assertEq(m.previewPayout(id, alice), 0);
        } else {
            m.claim(id);
            assertEq(usdc.balanceOf(alice), FUNDS + 5e6);
        }
    }

    function testFuzz_ConstructorWindow(uint64 window) public {
        if (window > 1 days) {
            vm.expectRevert(abi.encodeWithSelector(ArcanoPredictMarket.InvalidDisputeWindow.selector, window, 1 days));
        }
        ArcanoPredictMarket x = new ArcanoPredictMarket(IERC20(address(usdc)), owner, resolver, window);
        if (window <= 1 days) assertEq(x.disputeWindow(), window);
    }

    function testFuzz_TimeoutRefundReturnsExactStakes(uint256 y, uint256 n, uint256 dt) public {
        y = bound(y, 0, MAX_STAKE);
        n = bound(n, 0, MAX_STAKE);
        vm.assume(y + n > 0);
        uint256 id = _create();
        if (y > 0) _bet(id, alice, true, y);
        if (n > 0) _bet(id, alice, false, n);
        dt = bound(dt, 3 days, 365 days);
        vm.warp(resultT + dt);
        assertTrue(m.isRefundable(id));
        assertEq(_claim(id, alice), y + n);
        assertEq(usdc.balanceOf(address(m)), 0);
    }
}
