require("dotenv").config();

const { ethers } = require("ethers");

const MAX_WALLETS = 100;
const BATCH_SIZE = 10;
const SUPPORTED_CHAIN_IDS = new Set([56n, 97n, 11155111n]);
const ROUTER_ABI = [
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint amountOutMin,address[] calldata path,address to,uint deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint amountIn,uint amountOutMin,address[] calldata path,address to,uint deadline)",
];
const TOKEN_ABI = [
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner,address spender) view returns (uint256)",
  "function approve(address spender,uint256 amount) returns (bool)",
];

function parseWalletKeys(value) {
  if (!value || !value.trim()) {
    throw new Error("TRADE_PRIVATE_KEYS must contain at least one private key");
  }

  const keys = value
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);

  if (keys.length > MAX_WALLETS) {
    throw new Error(`At most ${MAX_WALLETS} wallet keys are allowed`);
  }

  const wallets = keys.map((key) => new ethers.Wallet(key));
  const addresses = wallets.map((wallet) => wallet.address.toLowerCase());

  if (new Set(addresses).size !== addresses.length) {
    throw new Error("TRADE_PRIVATE_KEYS contains duplicate wallet addresses");
  }

  return wallets;
}

function requiredAddress(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return ethers.getAddress(value);
}

async function createTradeContext() {
  const rpcUrl = process.env.TRADING_RPC_URL;
  if (!rpcUrl) {
    throw new Error("TRADING_RPC_URL is required");
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  if (!SUPPORTED_CHAIN_IDS.has(network.chainId)) {
    throw new Error(
      `Unsupported chain ID ${network.chainId}; use BNB Chain (56), BNB Chain testnet (97), or Sepolia (11155111)`
    );
  }

  const routerAddress = requiredAddress("TRADING_ROUTER_ADDRESS");
  const wrappedNativeAddress = requiredAddress("WRAPPED_NATIVE_ADDRESS");
  const tokenAddress = requiredAddress("TOKEN_ADDRESS");

  for (const [name, address] of [
    ["TRADING_ROUTER_ADDRESS", routerAddress],
    ["WRAPPED_NATIVE_ADDRESS", wrappedNativeAddress],
    ["TOKEN_ADDRESS", tokenAddress],
  ]) {
    if ((await provider.getCode(address)) === "0x") {
      throw new Error(`${name} has no contract code on chain ${network.chainId}`);
    }
  }

  const wallets = parseWalletKeys(process.env.TRADE_PRIVATE_KEYS).map((wallet) =>
    wallet.connect(provider)
  );
  return {
    provider,
    network,
    routerAddress,
    wrappedNativeAddress,
    tokenAddress,
    wallets,
  };
}

async function runForAllWallets(wallets, operationName, operation) {
  let failures = 0;

  for (let offset = 0; offset < wallets.length; offset += BATCH_SIZE) {
    const batch = wallets.slice(offset, offset + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (wallet) => {
        console.log(`${operationName}: starting ${wallet.address}`);
        const tx = await operation(wallet);
        if (!tx) {
          return;
        }
        console.log(`${operationName}: submitted ${wallet.address} ${tx.hash}`);
        const receipt = await tx.wait();
        if (!receipt || receipt.status !== 1) {
          throw new Error(`Transaction failed: ${tx.hash}`);
        }
        console.log(`${operationName}: confirmed ${wallet.address} ${tx.hash}`);
      })
    );

    for (let index = 0; index < results.length; index += 1) {
      const result = results[index];
      if (result.status === "rejected") {
        failures += 1;
        console.error(
          `${operationName}: failed ${batch[index].address}: ${result.reason.message || result.reason}`
        );
      }
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} of ${wallets.length} wallet operations failed`);
  }
}

async function buyAll(context) {
  const amount = process.env.BUY_NATIVE_AMOUNT;
  if (!amount || !/^\d+(\.\d+)?$/.test(amount)) {
    throw new Error("BUY_NATIVE_AMOUNT must be a positive native-coin amount");
  }
  const value = ethers.parseEther(amount);
  if (value <= 0n) {
    throw new Error("BUY_NATIVE_AMOUNT must be greater than zero");
  }

  console.warn(
    "WARNING: 100% slippage is enabled (minimum output is zero); trades may receive little or no tokens."
  );
  await runForAllWallets(context.wallets, "Buy", async (wallet) => {
    const router = new ethers.Contract(
      context.routerAddress,
      ROUTER_ABI,
      wallet
    );
    const deadline = Math.floor(Date.now() / 1000) + 120;
    return router.swapExactETHForTokensSupportingFeeOnTransferTokens(
      0n,
      [context.wrappedNativeAddress, context.tokenAddress],
      wallet.address,
      deadline,
      { value }
    );
  });
}

async function sellAll(context) {
  console.warn(
    "WARNING: 100% slippage is enabled (minimum output is zero); sales may receive little or no native coin."
  );
  await runForAllWallets(context.wallets, "Sell", async (wallet) => {
    const token = new ethers.Contract(context.tokenAddress, TOKEN_ABI, wallet);
    const balance = await token.balanceOf(wallet.address);
    if (balance === 0n) {
      console.log(`Sell: skipping ${wallet.address}; token balance is zero`);
      return null;
    }

    const allowance = await token.allowance(wallet.address, context.routerAddress);
    if (allowance < balance) {
      if (allowance > 0n) {
        const resetTx = await token.approve(context.routerAddress, 0n);
        console.log(`Sell: resetting allowance ${wallet.address} ${resetTx.hash}`);
        const resetReceipt = await resetTx.wait();
        if (!resetReceipt || resetReceipt.status !== 1) {
          throw new Error(`Allowance reset failed: ${resetTx.hash}`);
        }
      }
      const approveTx = await token.approve(context.routerAddress, balance);
      console.log(`Sell: approving ${wallet.address} ${approveTx.hash}`);
      const approveReceipt = await approveTx.wait();
      if (!approveReceipt || approveReceipt.status !== 1) {
        throw new Error(`Token approval failed: ${approveTx.hash}`);
      }
    }

    const router = new ethers.Contract(
      context.routerAddress,
      ROUTER_ABI,
      wallet
    );
    const deadline = Math.floor(Date.now() / 1000) + 120;
    return router.swapExactTokensForETHSupportingFeeOnTransferTokens(
      balance,
      0n,
      [context.tokenAddress, context.wrappedNativeAddress],
      wallet.address,
      deadline
    );
  });
}

async function main() {
  const action = process.argv[2];
  if (action !== "buy" && action !== "sell") {
    throw new Error("Usage: node scripts/trade.js <buy|sell>");
  }

  const context = await createTradeContext();
  console.log(
    `Trading on chain ${context.network.chainId} with ${context.wallets.length} wallet(s)`
  );
  if (action === "buy") {
    await buyAll(context);
  } else {
    await sellAll(context);
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { parseWalletKeys };
