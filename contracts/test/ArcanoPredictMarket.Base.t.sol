// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ArcanoPredictMarket} from "../ArcanoPredictMarket.sol";
import {MockERC20} from "../test-helpers/MockERC20.sol";

/// @dev Shared fixtures. Contains no test/fuzz/invariant functions.
abstract contract ArcanoPredictMarketTestBase is Test {
    ArcanoPredictMarket internal m;
    MockERC20 internal usdc;

    address internal owner = makeAddr("owner");
    address internal resolver = makeAddr("resolver");
    address internal creator = makeAddr("creator");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal stranger = makeAddr("stranger");

    uint64 internal constant WINDOW = 7200;
    uint256 internal constant T0 = 1_700_000_000;
    uint256 internal constant FUNDS = 1_000_000e6;

    uint64 internal closeT;
    uint64 internal resultT;

    function setUp() public virtual {
        vm.warp(T0);
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);
        m = _deployMarket(WINDOW);
        closeT = uint64(T0 + 1 days);
        resultT = uint64(T0 + 2 days);
    }

    function _users() internal view returns (address[6] memory u) {
        u = [creator, alice, bob, carol, stranger, owner];
    }

    /// @dev Deploys a fresh market contract and funds/approves all test users for it.
    function _deployMarket(uint64 w) internal returns (ArcanoPredictMarket x) {
        x = new ArcanoPredictMarket(IERC20(address(usdc)), owner, resolver, w);
        address[6] memory u = _users();
        for (uint256 i = 0; i < u.length; i++) {
            if (usdc.balanceOf(u[i]) < FUNDS) usdc.mint(u[i], FUNDS);
            vm.prank(u[i]);
            usdc.approve(address(x), type(uint256).max);
        }
    }

    function _create() internal returns (uint256 id) {
        vm.prank(creator);
        id = m.createMarket("Will it happen?", closeT, resultT);
    }

    function _bet(uint256 id, address user, bool yes, uint256 amt) internal {
        vm.prank(user);
        m.bet(id, yes, amt);
    }

    function _resolve(uint256 id, address who, bool yes) internal {
        vm.prank(who);
        m.resolve(id, yes);
    }

    function _claim(uint256 id, address who) internal returns (uint256 got) {
        uint256 before_ = usdc.balanceOf(who);
        vm.prank(who);
        m.claim(id);
        got = usdc.balanceOf(who) - before_;
    }

    /// @dev Warp to resultTime, propose by the resolver, then warp past the dispute window.
    function _settle(uint256 id, bool yes) internal {
        vm.warp(resultT);
        _resolve(id, resolver, yes);
        vm.warp(block.timestamp + WINDOW);
    }

    function _market(uint256 id) internal view returns (ArcanoPredictMarket.Market memory) {
        return m.getMarket(id);
    }
}
