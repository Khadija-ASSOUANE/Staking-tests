# Staking Rewards Smart Contract Testing

A comprehensive test suite for a Synthetix-inspired staking rewards contract, built with Hardhat and TypeScript. 57 tests covering the complete staking lifecycle — from deployment and reward configuration to staking, withdrawing, reward calculation, and security validation.

---

## 🏗️ Project Overview

This project tests a **StakingRewards** contract — a stripped-down version of the battle-tested Synthetix StakingRewards pattern, one of the most widely used DeFi primitives. Users stake one ERC-20 token and earn another ERC-20 token as rewards over time.

---

## 🛠️ Tech Stack

| Tool | Purpose |
|---|---|
| Solidity ^0.8.26 | Smart contract language |
| Hardhat v2 | Development and testing framework |
| Ethers.js v6 | Blockchain interaction |
| TypeScript + ts-node | Test code |
| Chai | Assertion library |
| OpenZeppelin Contracts v5 | ERC-20 base contracts |

---

## 📦 Contracts

### StakingRewards.sol
```
Stripped down version of Synthetix StakingRewards
Source: solidity-by-example.org/defi/staking-rewards
```

Key features:
- Two token model — stake one token, earn another
- Time-based reward distribution (per second rate)
- Proportional rewards based on stake share
- Owner-controlled reward configuration
- Reward rollover when period extended mid-stream

### ERC20Token.sol
```
Simple ERC-20 token used for both staking and reward tokens in tests
```

---

## ⚙️ How StakingRewards Works

### The Two Token Model
```
Staking Token  → what users deposit (lock up)
Reward Token   → what users earn over time
```

### Reward Calculation
```
rewardRate = totalRewards / duration
userReward = rewardRate × timeStaked × (userStake / totalStake)
```

### The Lifecycle
```
1. Owner calls setRewardsDuration(seconds)
2. Owner transfers reward tokens to contract
3. Owner calls notifyRewardAmount(amount)
   → rewardRate calculated
   → finishAt = now + duration
4. Users call stake(amount) → start earning
5. Time passes → rewards accumulate per second
6. Users call earned(address) → check rewards
7. Users call getReward() → claim rewards
8. Users call withdraw(amount) → get tokens back
```

### Key Math Concept — rewardPerTokenStored
```
Tracks cumulative rewards per staked token using an accumulator
→ O(1) calculation for any user at any time
→ no expensive loops through all stakers
→ the genius of the Synthetix design
```

---

## 📋 Test Coverage — 57 Tests

| Block | Tests | What's Covered |
|---|---|---|
| Deployment | 7 | Owner, token addresses, initial zero state |
| setRewardsDuration | 5 | Duration update, access control, active period protection |
| notifyRewardAmount | 7 | Reward rate calculation, finishAt, balance check, mid-period rollover |
| stake() | 8 | Balance updates, transfer verification, zero amount, approval, accumulation |
| withdraw() | 8 | Balance decrease, token return, partial/full withdrawal, rewards preserved |
| earned() | 6 | Time-based accrual, proportionality, post-claim reset, finishAt cap |
| getReward() | 5 | Transfer correctness, state reset, zero reward, multiple claims |
| rewardPerToken() | 4 | Zero supply case, time increase, finishAt cap, rate proportionality |
| lastTimeRewardApplicable() | 3 | Active period, post-finishAt, pre-notify state |
| Security | 4 | Underflow protection, reward cap, balance invariant, multi-staker sum |

---

## 🔐 Security Concepts Tested

### Reward Invariant
```
rewardRate × duration ≤ rewardsToken.balanceOf(contract)
Contract can never promise more rewards than it holds
```

### Underflow Protection
```
withdraw(amount > staked) → automatic revert
Solidity 0.8+ arithmetic overflow protection
```

### Reward Cap Enforcement
```
Rewards stop accruing at finishAt
Late claimers get same amount as timely claimers
No extra rewards for claiming after period ends
```

### Multi-Staker Invariant
```
Sum of all earned rewards ≤ total funded amount
Rewards correctly split proportionally between stakers
```

---

## 🚀 Getting Started

### Prerequisites
```bash
node >= 18
npm >= 8
```

### Install dependencies
```bash
npm install
```

### Compile contracts
```bash
npx hardhat compile
```

### Run all tests
```bash
npx hardhat test
```

### Run specific test file
```bash
npx hardhat test test/StakingRewards.ts
```

### Run specific test
```bash
npx hardhat test test/StakingRewards.ts --grep "TC-42"
```

---

## 📁 Project Structure

```
staking-tests/
├── contracts/
│   ├── StakingRewards.sol    ← Synthetix-inspired staking contract
│   └── ERC20Token.sol        ← Simple ERC-20 for testing
├── test/
│   └── StakingRewards.ts     ← 57 tests across 10 blocks
├── hardhat.config.ts
├── tsconfig.json
└── package.json
```

---

## 🧪 Key Testing Patterns

### Deploy Helper
```typescript
async function deploy() {
  const [owner, alice, bob, carol] = await ethers.getSigners();
  const stakingToken = await ERC20TokenFactory.deploy("Staking Token", "STK");
  const rewardToken = await ERC20TokenFactory.deploy("Reward Token", "RWD");
  const staking = await StakingRewardsFactory.deploy(
    await stakingToken.getAddress(),
    await rewardToken.getAddress()
  );
  // distribute tokens + approve staking contract
  return { staking, stakingToken, rewardToken, owner, alice, bob, carol };
}
```

### Setup Rewards Helper
```typescript
async function setupRewards(staking, rewardToken, owner, duration, amount) {
  await staking.connect(owner).setRewardsDuration(duration);
  await rewardToken.transfer(await staking.getAddress(), amount);
  await staking.connect(owner).notifyRewardAmount(amount);
}
```

### Time Manipulation — NEW concept vs Governor tests
```typescript
// advance blockchain time by X seconds (not blocks)
async function increaseTime(seconds) {
  await ethers.provider.send("evm_increaseTime", [seconds]);
  await ethers.provider.send("evm_mine");
}
```

### Reward Tolerance Pattern
```typescript
// rewards have slight variance due to block timing
expect(received).to.be.closeTo(
  expected,
  20n * 10n ** 18n   // 20 token tolerance for timing variance
);
```

---

## 📄 Contract Overview

```solidity
contract StakingRewards {
    IERC20 public immutable stakingToken;
    IERC20 public immutable rewardsToken;
    address public owner;

    uint256 public duration;         // reward period length (seconds)
    uint256 public finishAt;         // when rewards end (timestamp)
    uint256 public updatedAt;        // last update timestamp
    uint256 public rewardRate;       // tokens per second
    uint256 public rewardPerTokenStored; // accumulated reward per token

    mapping(address => uint256) public userRewardPerTokenPaid;
    mapping(address => uint256) public rewards;
    uint256 public totalSupply;      // total staked tokens
    mapping(address => uint256) public balanceOf; // per-user stake

    function stake(uint256 _amount) external          // deposit tokens
    function withdraw(uint256 _amount) external       // retrieve tokens
    function getReward() external                     // claim rewards
    function earned(address _account) public view     // check rewards
    function setRewardsDuration(uint256) external     // owner: set period
    function notifyRewardAmount(uint256) external     // owner: fund rewards
}
```

---

## 💡 New Concepts Introduced (vs ERC-20 & Governor tests)

| Concept | Description |
|---|---|
| `evm_increaseTime` | Advance blockchain time in seconds (not blocks) |
| Two-token staking | Separate staking and reward tokens |
| Reward rate math | `rewardRate = amount / duration` |
| `rewardPerTokenStored` | O(1) reward accumulator pattern |
| `updateReward` modifier | Syncs rewards before any state change |
| `lastTimeRewardApplicable` | Caps rewards at finishAt |
| Timing tolerance | `closeTo()` for time-sensitive assertions |
| Reward invariant testing | Sum of rewards ≤ total funded |

---

## ✅ Sample Test Results

```
StakingRewards
  Deployment
    ✔ TC-01: owner = deployer
    ✔ TC-02: stakingToken = correct address
    ✔ TC-03: rewardsToken = correct address
    ✔ TC-04: duration = 0 initially
    ✔ TC-05: finishAt = 0 initially
    ✔ TC-06: rewardRate = 0 initially
    ✔ TC-07: totalSupply = 0 initially
  setRewardsDuration
    ✔ TC-08: owner sets duration → updated correctly
    ✔ TC-09: non-owner calls → reverts not authorized
    ...

57 passing (3s)
```

---

## 📚 About

This project is part of a blockchain QA learning path covering three core DeFi primitives:
- **ERC-20 Token** — token standards and transfer mechanics
- **Governor DAO** — on-chain governance and voting
- **Staking Rewards** — DeFi yield mechanics (this project)
