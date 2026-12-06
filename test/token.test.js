const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("CREPE", function () {
  async function deployFixture() {
    const [owner, holder] = await ethers.getSigners();

    const weth = await ethers.deployContract("MockERC20Pair");
    const factory = await ethers.deployContract(
      "MockUniswapV2Factory",
      [await weth.getAddress()]
    );
    const router = await ethers.deployContract("MockUniswapV2Router", [
      await factory.getAddress(),
      await weth.getAddress(),
    ]);

    const token = await ethers.deployContract("CREPE", [
      await router.getAddress(),
    ]);

    return { owner, holder, router, token };
  }

  it("uses the COOKED name and symbol with a 1 billion token supply", async function () {
    const { owner, token } = await deployFixture();

    expect(await token.name()).to.equal("COOKED");
    expect(await token.symbol()).to.equal("COOKED");
    expect(await token.totalSupply()).to.equal(1_000_000_000n * 10n ** 9n);
    expect(await token.owner()).to.equal(owner.address);
  });

  it("limits sells to 10% but leaves the remainder in the holder wallet", async function () {
    const { owner, holder, token } = await deployFixture();
    const initialAmount = 1000n;

    await token.transfer(holder.address, initialAmount);
    await token.setSellCooldownEnabled(true);

    const pair = await token.uniswapV2Pair();
    await token.connect(holder).transfer(pair, initialAmount);

    expect(await token.balanceOf(holder.address)).to.equal(900n);
  });

  it("does not limit whitelisted users", async function () {
    const { owner, holder, token } = await deployFixture();
    const initialAmount = 1000n;

    await token.transfer(holder.address, initialAmount);
    await token.whitelist(holder.address);
    await token.setSellCooldownEnabled(true);

    const pair = await token.uniswapV2Pair();
    await token.connect(holder).transfer(pair, initialAmount);

    expect(await token.balanceOf(holder.address)).to.equal(0n);
  });

  it("allocates 30% of collected tax tokens to liquidity and sends the LP tokens to the owner", async function () {
    const { owner, holder, router, token } = await deployFixture();
    const sellAmount = 100_000n;
    const taxWallet = await token.marketingWallet();
    const taxWalletBalanceBefore = await ethers.provider.getBalance(taxWallet);
    await owner.sendTransaction({
      to: await router.getAddress(),
      value: ethers.parseEther("1"),
    });

    await token.transfer(holder.address, sellAmount);
    await token.connect(holder).transfer(await token.uniswapV2Pair(), sellAmount);
    expect(await token.balanceOf(await token.getAddress())).to.equal(5_000n);

    const receipt = await (await token.manualSwapBack()).wait();
    const routerAddress = (await router.getAddress()).toLowerCase();
    const routerEvents = receipt.logs
      .filter((log) => log.address.toLowerCase() === routerAddress)
      .map((log) => router.interface.parseLog(log));

    const liquidityEvent = routerEvents.find(
      (event) => event.name === "LiquidityAdded"
    );
    expect(liquidityEvent.args.recipient).to.equal(owner.address);
    expect(liquidityEvent.args.tokenAmount).to.equal(750n);

    const swapAmounts = routerEvents
      .filter((event) => event.name === "TokensSwappedForETH")
      .map((event) => event.args.amountIn);
    expect(swapAmounts).to.deep.equal([750n, 3_500n]);
    expect(await ethers.provider.getBalance(taxWallet)).to.equal(
      taxWalletBalanceBefore + 3_500n
    );
  });
});
