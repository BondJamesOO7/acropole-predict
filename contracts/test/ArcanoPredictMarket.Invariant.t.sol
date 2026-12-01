// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";
import {ArcanoPredictMarketTestBase} from "./ArcanoPredictMarket.Base.t.sol";

/// @dev The only surface the invariant fuzzer drives. Tracks ghost deposits/payouts per market.
contract ArcanoPredictHandler is Test {
    ArcanoPredictMarket public immutable m;
    MockERC20 public immutable usdc;
    address public immutable owner;
    address public immutable resolver;

    uint256 public constant MAX_MARKETS = 4;
    address[] internal _actors;

    uint256 public totalDeposited;
    uint256 public totalPaid;
    mapping(uint256 => uint256) public deposited;
    mapping(uint256 => uint256) public paid;

    constructor(ArcanoPredictMarket m_, MockERC20 usdc_, address owner_, address resolver_) {
        m = m_;
        usdc = usdc_;
        owner = owner_;
        resolver = resolver_;
        for (uint256 i = 0; i < 4; i++) {
            address a = makeAddr(string.concat("actor", vm.toString(i)));
            _actors.push(a);
            vm.prank(a);
            usdc_.approve(address(m_), type(uint256).max);
        }
    }

    function actorCount() external view returns (uint256) {
        return _actors.length;
    }

    function actorAt(uint256 i) external view returns (address) {
        return _actors[i];
    }

    function _actor(uint256 seed) internal view returns (address) {
        return _actors[seed % _actors.length];
    }

    function _marketId(uint256 seed) internal view returns (bool ok, uint256 id) {
        uint256 n = m.marketCount();
        if (n == 0) return (false, 0);
        return (true, seed % n);
    }

    function createMarket(uint256 actorSeed, uint256 closeDelta, uint256 resultDelta) external {
        if (m.marketCount() >= MAX_MARKETS) return;
        uint256 close = block.timestamp + bound(closeDelta, 1, 3 days);
        uint256 result = close + bound(resultDelta, 2 hours, 10 days);
        vm.prank(_actor(actorSeed));
        m.createMarket("q", uint64(close), uint64(result));
    }

    function bet(uint256 actorSeed, uint256 marketSeed, bool isYes, uint256 amount) external {
        (bool ok, uint256 id) = _marketId(marketSeed);
        if (!ok || block.timestamp >= m.getMarket(id).closeTime) return;
        amount = bound(amount, 1, 1e9);
        address a = _actor(actorSeed);
        usdc.mint(a, amount);
        vm.prank(a);
        m.bet(id, isYes, amount);
        deposited[id] += amount;
        totalDeposited += amount;
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 2 days));
    }

    function resolve(uint256 marketSeed, uint256 whoSeed, bool yes) external {
        (bool ok, uint256 id) = _marketId(marketSeed);
        if (!ok) return;
        address who = whoSeed % 3 == 0 ? owner : (whoSeed % 3 == 1 ? resolver : m.getMarket(id).creator);
        vm.prank(who);
        try m.resolve(id, yes) {} catch {}
    }

    function overrideResult(uint256 marketSeed, bool yes) external {
        (bool ok, uint256 id) = _marketId(marketSeed);
        if (!ok) return;
        vm.prank(owner);
        try m.overrideResult(id, yes) {} catch {}
    }

    function finalize(uint256 marketSeed) external {
        (bool ok, uint256 id) = _marketId(marketSeed);
        if (!ok) return;
        try m.finalize(id) {} catch {}
    }

    function claim(uint256 actorSeed, uint256 marketSeed) external {
        (bool ok, uint256 id) = _marketId(marketSeed);
        if (!ok) return;
        address a = _actor(actorSeed);
        uint256 before_ = usdc.balanceOf(a);
        vm.prank(a);
        try m.claim(id) {
            uint256 got = usdc.balanceOf(a) - before_;
            paid[id] += got;
            totalPaid += got;
        } catch {}
    }
}

contract ArcanoPredictMarketInvariantTest is ArcanoPredictMarketTestBase {
    ArcanoPredictHandler internal h;

    function setUp() public override {
        super.setUp();
        h = new ArcanoPredictHandler(m, usdc, owner, resolver);
        targetContract(address(h));
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 64
    function invariant_BalanceEqualsDepositsMinusPayouts() public view {
        assertEq(usdc.balanceOf(address(m)), h.totalDeposited() - h.totalPaid());
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 64
    function invariant_BalanceCoversAllClaimableAndMarketsAreIsolated() public view {
        uint256 n = m.marketCount();
        uint256 totalClaimable;
        for (uint256 id = 0; id < n; id++) {
            assertLe(h.paid(id), h.deposited(id), "market paid more than it received");
            uint256 marketClaimable;
            for (uint256 i = 0; i < h.actorCount(); i++) {
                marketClaimable += m.previewPayout(id, h.actorAt(i));
            }
            assertLe(marketClaimable, h.deposited(id) - h.paid(id), "claims exceed this market's own funds");
            totalClaimable += marketClaimable;
        }
        assertLe(totalClaimable, usdc.balanceOf(address(m)), "claims exceed contract balance");
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 64
    function invariant_SettledMarketWithNoClaimantsLeftHasNoDust() public view {
        uint256 n = m.marketCount();
        for (uint256 id = 0; id < n; id++) {
            if (!(m.getMarket(id).resolved || m.isRefundable(id))) continue;
            uint256 claimable;
            for (uint256 i = 0; i < h.actorCount(); i++) {
                claimable += m.previewPayout(id, h.actorAt(i));
            }
            if (claimable == 0) {
                assertEq(h.deposited(id), h.paid(id), "dust left in fully claimed market");
            }
        }
    }
}
