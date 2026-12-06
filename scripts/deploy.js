const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);

  let routerAddress = process.env.UNISWAP_V2_ROUTER_ADDRESS;

  if (!routerAddress) {
    const wethFactory = await ethers.getContractFactory("MockERC20Pair");
    const weth = await wethFactory.deploy();
    await weth.waitForDeployment();

    const mockFactoryFactory =
      await ethers.getContractFactory("MockUniswapV2Factory");
    const mockFactory = await mockFactoryFactory.deploy(
      await weth.getAddress()
    );
    await mockFactory.waitForDeployment();

    const mockRouterFactory =
      await ethers.getContractFactory("MockUniswapV2Router");
    const mockRouter = await mockRouterFactory.deploy(
      await mockFactory.getAddress(),
      await weth.getAddress()
    );
    await mockRouter.waitForDeployment();
    routerAddress = await mockRouter.getAddress();

    console.log("Mock WETH:", await weth.getAddress());
    console.log("Mock Factory:", await mockFactory.getAddress());
    console.log("Mock Router:", routerAddress);
  } else {
    console.log("Using router:", routerAddress);
  }

  const tokenFactory = await ethers.getContractFactory("CREPE");
  const token = await tokenFactory.deploy(routerAddress);
  await token.waitForDeployment();

  console.log("CREPE deployed to:", await token.getAddress());
  console.log("Router used:", routerAddress);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
