# COOKED Token

COOKED is a Solidity ERC-20 token project built with Hardhat. It includes a
tax-and-liquidity mechanism, owner-managed fees and address lists, an optional
per-transaction sell limit, deployment tooling, and scripts for submitting
buys or sells from multiple wallets.

> **Use test funds first.** The trading scripts set the minimum output to zero
> (100% slippage), so a transaction can execute while receiving little or no
> tokens/native coin. The scripts sign transactions directly with the private
> keys in `.env`.

## Project layout

| Path | Purpose |
| --- | --- |
| `contract/token.sol` | COOKED token implementation (the Solidity contract is named `CREPE`). |
| `contract/MockUniswapV2.sol` | Minimal mock router/factory used for local tests and trial deployments only. |
| `scripts/deploy.js` | Deploys the token and, if no router is configured, mock DEX contracts. |
| `scripts/trade.js` | Batch-buy and batch-sell CLI. |
| `test/token.test.js` | Focused tests for token metadata/supply, sell limit, whitelist, and tax distribution. |
| `test/trade.test.js` | Tests for batch-wallet key validation. |
| `hardhat.config.js` | Solidity compiler, test paths, supported deployment networks, and explorer API keys. |
| `.env.example` | Environment-variable template. |

Generated Hardhat artifacts, dependencies, and `.env` are ignored by Git.

## Requirements

- Node.js and npm
- An RPC endpoint for the network you intend to use
- Testnet native coin for test deployments and transaction gas
- A V2-compatible router and its wrapped-native token address for real swaps

Install the project's Node.js dependencies from `package.json`:

```powershell
npm install
```

Copy the example environment settings to a local `.env` file in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` locally after copying it. **Never commit or share the real file or
private keys.**

## Token behavior

### Metadata and supply

- Name: `COOKED`
- Symbol: `COOKED`
- Decimals: 9
- Initial supply: 1 billion tokens, minted to the deployer/owner
- The contract owner is initially the deploying wallet. Ownership can later be
  transferred or renounced through the inherited Ownable functions.

### Buy, sell, and transfer fees

Fees are expressed in basis points: 10,000 is 100%.

- Initial buy fee: 5%
- Initial sell fee: 5%
- Initial ordinary transfer fee: 0%
- Buy and sell fee setters require a total fee from 0.01% through 10%.
- Transfer fee setter caps the total transfer fee at 10%; it permits 0%.

Collected fee tokens accumulate in the token contract. During swap-back, 30% of
the collected token amount is allocated to liquidity and the other 70% is
swapped for the native coin and sent to `marketingWallet` (the tax wallet).
The initial tax wallet is `0x00fB55f4CbB8a2526Dc07Be23171EeD7759FF7DE`; the owner
can update it to a non-zero externally owned address.

The liquidity operation swaps half of its token allocation for native coin,
then supplies that coin and the other half of the tokens to the router. LP
tokens from this automatic liquidity operation are minted to the current
`owner()`.

Swap-back can run automatically when the contract balance reaches
`swapTokensAtAmount`, if swap-back is enabled. The owner can also call
`manualSwapBack()` when the contract has fee tokens.

### Sell limit

The sell cooldown is an optional per-transaction limit (it does not measure
elapsed time):

- When enabled, a non-whitelisted holder can send at most 10% of their current
  wallet balance to a recognized AMM pair in one transaction.
- If the requested amount is larger, the transfer amount is reduced rather
  than reverting; the unsold balance stays in the wallet.
- Buying is not limited by this setting.
- Whitelisted addresses are exempt from fees and this sell limit.

The owner can enable or disable the setting with `setSellCooldownEnabled`,
`enableSellCooldown`, or `disableSellCooldown`.

### Whitelist and blacklist

Only the owner can manage these lists:

- `whitelist(address)` and `removeFromWhitelist(address)`
- `blacklist(address)` and `removeFromBlacklist(address)`

Blacklisted addresses cannot send or receive tokens. Adding an address to one
list removes it from the other. The owner cannot be blacklisted.

### Other owner controls

The owner can change the tax wallet, swap-back threshold and swap-back status;
exclude addresses from fees; update AMM-pair classification; update buy, sell,
and transfer fees; and recover native coin or unrelated ERC-20 tokens held by
the contract. The contract does not allow the owner-recovery function to
withdraw COOKED tokens held by the contract.

Review the contract source and understand these controls before deployment.
Renouncing ownership makes owner-only functions unavailable.

## Compile and test

Compile the Solidity contracts with the compiler and optimizer settings in
`hardhat.config.js`:

```bash
npm run compile
```

Run the automated tests under `test/` on Hardhat's local network:

```bash
npm test
```

The tests cover selected behavior; they do **not** exercise every public
read/write function, every owner-only failure case, or real PancakeSwap
integration. Mock-router tests validate the intended allocation and recipient,
not actual pool execution. Run integration tests against a controlled test
environment before using real funds.

## Sepolia deployment

Set these variables in `.env`:

```dotenv
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_PROJECT_ID
PRIVATE_KEY=YOUR_TESTNET_DEPLOYER_PRIVATE_KEY
ETHERSCAN_API_KEY=YOUR_ETHERSCAN_API_KEY
UNISWAP_V2_ROUTER_ADDRESS=
```

`PRIVATE_KEY` must be a test-only deployer key funded with Sepolia ETH for gas.
Do not use a wallet that holds valuable assets.

Compile the contracts, then deploy `CREPE` to Sepolia using the RPC URL and
deployer key in `.env`:

```bash
npm run compile       # Compile Solidity sources
npm run deploy:sepolia # Deploy to Sepolia
```

`npm run deploy:sepolia` deploys mock DEX contracts first if
`UNISWAP_V2_ROUTER_ADDRESS` is empty. Set that variable to a real compatible
router address to deploy against a real Sepolia V2 DEX instead.

### Important router behavior

- If `UNISWAP_V2_ROUTER_ADDRESS` is **empty**, `scripts/deploy.js` deploys
  mock WETH, factory, and router contracts, then deploys COOKED against them.
  This is for deployment-flow trials only; the mocks are not a real DEX and
  cannot provide real PancakeSwap trading or liquidity.
- For a real Sepolia DEX trial, provide the address of a compatible V2 router
  whose factory and wrapped-native token are deployed on Sepolia. Verify these
  addresses independently before deploying.
- The deployment script logs the token and router addresses. Save them for
  later use.

The constructor creates the token/native pair through the configured router's
factory. A router with no compatible `factory()` or `WETH()` implementation
will not work.

## Verify the deployed contract

The Hardhat Verify plugin is configured for Etherscan (Sepolia) and BscScan
(BNB Chain mainnet and testnet). Add the matching explorer API key and network
RPC URL to `.env`:

```dotenv
ETHERSCAN_API_KEY=YOUR_ETHERSCAN_API_KEY
BSCSCAN_API_KEY=YOUR_BSCSCAN_API_KEY
SEPOLIA_RPC_URL=
BSC_RPC_URL=
BSC_TESTNET_RPC_URL=
PRIVATE_KEY=YOUR_DEPLOYER_PRIVATE_KEY
```

Create an API key in the relevant explorer account. The API key is used for
source verification; `PRIVATE_KEY` is the deployer account used to configure
the network. Keep both local and never commit `.env`.

The COOKED constructor takes the router address as its sole argument. Replace
`TOKEN_ADDRESS` with the deployed COOKED address and `ROUTER_ADDRESS` with the
exact router address passed to the constructor. These are command-line
placeholders, not literal values or automatically loaded `.env` variables.

Use the Sepolia command to submit the source for verification on Etherscan:

```bash
npx hardhat verify --network sepolia TOKEN_ADDRESS ROUTER_ADDRESS
```

Use the BNB Chain testnet command to submit the source to BscScan testnet:

```bash
npx hardhat verify --network bscTestnet TOKEN_ADDRESS ROUTER_ADDRESS
```

Use the BNB Chain mainnet command to submit the source to BscScan:

```bash
npx hardhat verify --network bsc TOKEN_ADDRESS ROUTER_ADDRESS
```

In each command, `npx hardhat verify` runs Hardhat's source-verification
plugin, `--network` selects the configured chain and explorer, the first
address identifies the deployed token, and the second supplies its constructor
argument. The plugin compares the locally compiled source and settings against
the deployed bytecode.

Equivalent npm shortcuts are available. Each forwards the token address and
router constructor argument to the corresponding Hardhat verification task:

```bash
npm run verify:sepolia -- TOKEN_ADDRESS ROUTER_ADDRESS
npm run verify:bsc-testnet -- TOKEN_ADDRESS ROUTER_ADDRESS
npm run verify:bsc -- TOKEN_ADDRESS ROUTER_ADDRESS
```

Verification requires matching compiler version and optimizer settings; this
project uses Solidity 0.8.25 with optimization enabled for 200 runs. A
successful verification publishes the source on the explorer; it does not
audit the contract or certify that a router/token is safe.

## Adding initial liquidity on PancakeSwap V2

Initial liquidity is **not** added by `swapAndLiquify`; that function only
handles later automatic liquidity from collected taxes. To add initial
liquidity through PancakeSwap's interface:

1. Connect the owner wallet to the correct network.
2. Select the COOKED token and the network's native coin/wrapped-native pair.
3. Enter the token and native-coin amounts and approve the token when prompted.
4. Before confirming, check that the LP-token recipient is the owner wallet.

The token contract cannot control the recipient selected in an external
PancakeSwap UI transaction. The automatic tax-liquidity path does use the
contract's current `owner()` as the LP recipient.

## Batch trading

The batch trader can operate on chain IDs **56 (BNB Chain)**, **97 (BNB Chain
testnet)**, and **11155111 (Sepolia)**. Use addresses and RPC endpoints that
all belong to the same chain.

Configure `.env`:

```dotenv
TRADING_RPC_URL=
TRADING_ROUTER_ADDRESS=
WRAPPED_NATIVE_ADDRESS=
TOKEN_ADDRESS=
BUY_NATIVE_AMOUNT=0.01
TRADE_PRIVATE_KEYS=0xPRIVATE_KEY_1,0xPRIVATE_KEY_2
```

| Variable | Meaning |
| --- | --- |
| `TRADING_RPC_URL` | RPC endpoint for the target chain. |
| `TRADING_ROUTER_ADDRESS` | Compatible V2 router contract on that chain. |
| `WRAPPED_NATIVE_ADDRESS` | WBNB on BNB Chain, or the wrapped native token on the selected test chain. |
| `TOKEN_ADDRESS` | Deployed token address to buy/sell. |
| `BUY_NATIVE_AMOUNT` | Native coin amount spent **per wallet** on a buy. Total spend scales with wallet count. |
| `TRADE_PRIVATE_KEYS` | Comma-separated private keys for up to 100 distinct wallets. |

Each wallet needs native coin to cover its buy and gas. For sells, each wallet
needs enough native coin to pay gas.

### Buy from all configured wallets

```bash
npm run buy:all
```

This runs `scripts/trade.js buy`. Each configured wallet submits a buy for
`BUY_NATIVE_AMOUNT`. Transactions are sent in
groups of up to 10 wallets; the script waits for each group before starting the
next. It uses 100% slippage (`amountOutMin = 0`) and prints a warning. A
successful transaction can still receive very little or no tokens.

### Sell from all configured wallets

```bash
npm run sell:all
```

This runs `scripts/trade.js sell`. The script checks each wallet's COOKED
balance, approves the router for that balance if needed, then attempts to sell
the full balance. Empty wallets are skipped. A token's own rules (for example,
the optional 10% sell limit, blacklist, or transfer fees) may reduce or prevent
a sale. The sell also uses 100% slippage, so output is not protected by a
minimum.

### Batch execution limitations

Transactions from multiple wallets are independent, not atomic. Some may
confirm while others fail; the script reports failures and continues through
the wallet list. Check each wallet's transaction result and balances afterward.
The router, token, and wrapped-native addresses are checked for deployed code,
but that does not prove they are trustworthy or contain liquidity.

## Security and operations checklist

- Use a separate test wallet and test funds before any production deployment.
- Never put private keys in source files, command history, screenshots, or
  committed files. `.env` is ignored by Git; `.env.example` contains placeholders.
- A comma-separated private-key list is highly sensitive. Anyone who obtains
  it can control the wallets' assets.
- Verify chain ID, RPC URL, router, wrapped-native address, and token address
  before running a batch.
- The buy/sell scripts intentionally use zero minimum output. This can result
  in severe losses on volatile or manipulated pools.
- An owner can change fees up to their configured limits, update wallet/pair
  settings, blacklist addresses, and control swap-back. Use a secure owner
  wallet and disclose these powers to token users.
- Adding liquidity through the UI is separate from automatic tax liquidity;
  verify the LP recipient shown in the UI before signing.
