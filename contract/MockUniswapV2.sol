// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

contract MockERC20Pair {}

contract MockUniswapV2Factory {
    address public immutable feeToSetter;
    address public immutable WETH_ADDRESS;
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;

    constructor(address wethAddress) {
        feeToSetter = msg.sender;
        WETH_ADDRESS = wethAddress;
    }

    function createPair(address tokenA, address tokenB) external returns (address pair) {
        address first = tokenA < tokenB ? tokenA : tokenB;
        address second = tokenA < tokenB ? tokenB : tokenA;
        require(first != address(0), "Zero address");
        require(getPair[first][second] == address(0), "Pair exists");

        pair = address(new MockERC20Pair());
        getPair[first][second] = pair;
        getPair[second][first] = pair;
        allPairs.push(pair);
    }
}

contract MockUniswapV2Router {
    address public immutable FACTORY;
    address public immutable WETH_ADDRESS;

    event TokensSwappedForETH(uint256 amountIn);
    event LiquidityAdded(
        address indexed recipient,
        uint256 tokenAmount,
        uint256 ethAmount
    );

    constructor(address factoryAddress, address wethAddress) {
        FACTORY = factoryAddress;
        WETH_ADDRESS = wethAddress;
    }

    function factory() external view returns (address) {
        return FACTORY;
    }

    function WETH() external view returns (address) {
        return WETH_ADDRESS;
    }

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256,
        address[] calldata,
        address recipient,
        uint256
    ) external {
        emit TokensSwappedForETH(amountIn);
        (bool success, ) = payable(recipient).call{value: amountIn}("");
        require(success, "Mock ETH payout failed");
    }

    function addLiquidityETH(
        address,
        uint256 amountTokenDesired,
        uint256,
        uint256,
        address to,
        uint256
    ) external payable returns (uint256, uint256, uint256) {
        emit LiquidityAdded(to, amountTokenDesired, msg.value);
        return (amountTokenDesired, msg.value, 0);
    }

    receive() external payable {}
}
