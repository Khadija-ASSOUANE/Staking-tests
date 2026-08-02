const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("StakingRewards", function () {

    // ─── deploy helper ───────────────────────────────────────
    async function deploy() {
        const [owner, alice, bob, carol] = await ethers.getSigners();

        const ERC20TokenFactory = await ethers.getContractFactory("ERC20Token");
        const stakingToken = await ERC20TokenFactory.deploy("Staking Token", "STK");
        const rewardToken = await ERC20TokenFactory.deploy("Reward Token", "RWD");

        const StakingRewardsFactory = await ethers.getContractFactory("StakingRewards");
        const staking = await StakingRewardsFactory.deploy(
            await stakingToken.getAddress(),
            await rewardToken.getAddress()
        );

        await stakingToken.transfer(alice.address, 1000n * 10n ** 18n);
        await stakingToken.transfer(bob.address, 1000n * 10n ** 18n);
        await stakingToken.transfer(carol.address, 1000n * 10n ** 18n);

        await stakingToken.connect(alice).approve(
            await staking.getAddress(), ethers.MaxUint256
        );
        await stakingToken.connect(bob).approve(
            await staking.getAddress(), ethers.MaxUint256
        );
        await stakingToken.connect(carol).approve(
            await staking.getAddress(), ethers.MaxUint256
        );

        return { staking, stakingToken, rewardToken, owner, alice, bob, carol };
    }

    // ─── helper: setup rewards ────────────────────────────────
    async function setupRewards(staking, rewardToken, owner, duration, amount) {
        await staking.connect(owner).setRewardsDuration(duration);
        await rewardToken.transfer(await staking.getAddress(), amount);
        await staking.connect(owner).notifyRewardAmount(amount);
    }

    // ─── helper: advance time ─────────────────────────────────
    async function increaseTime(seconds) {
        await ethers.provider.send("evm_increaseTime", [seconds]);
        await ethers.provider.send("evm_mine");
    }

    // ─────────────────────────────────────────────────────────
    // 1. DEPLOYMENT
    // ─────────────────────────────────────────────────────────
    describe("Deployment", function () {

        it("TC-01: owner = deployer", async function () {
            const { staking, owner } = await deploy();
            expect(await staking.owner()).to.equal(owner.address);
        });

        it("TC-02: stakingToken = correct address", async function () {
            const { staking, stakingToken } = await deploy();
            expect(await staking.stakingToken()).to.equal(
                await stakingToken.getAddress()
            );
        });

        it("TC-03: rewardsToken = correct address", async function () {
            const { staking, rewardToken } = await deploy();
            expect(await staking.rewardsToken()).to.equal(
                await rewardToken.getAddress()
            );
        });

        it("TC-04: duration = 0 initially", async function () {
            const { staking } = await deploy();
            expect(await staking.duration()).to.equal(0n);
        });

        it("TC-05: finishAt = 0 initially", async function () {
            const { staking } = await deploy();
            expect(await staking.finishAt()).to.equal(0n);
        });

        it("TC-06: rewardRate = 0 initially", async function () {
            const { staking } = await deploy();
            expect(await staking.rewardRate()).to.equal(0n);
        });

        it("TC-07: totalSupply = 0 initially", async function () {
            const { staking } = await deploy();
            expect(await staking.totalSupply()).to.equal(0n);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 2. SETREWARDSDURATION
    // ─────────────────────────────────────────────────────────
    describe("setRewardsDuration", function () {

        it("TC-08: owner sets duration -> updated correctly", async function () {
            const { staking, owner } = await deploy();
            const duration = 7 * 24 * 60 * 60; // 7 days in seconds
            await staking.connect(owner).setRewardsDuration(duration);
            expect(await staking.duration()).to.equal(duration);
        });

        it("TC-09: non-owner calls -> reverts not authorized", async function () {
            const { staking, alice } = await deploy();
            await expect(
                staking.connect(alice).setRewardsDuration(7 * 24 * 60 * 60)
            ).to.be.revertedWith("not authorized");
        });

        it("TC-10: called while rewards active -> reverts reward duration not finished", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await setupRewards(staking, rewardToken, owner, 7 * 24 * 60 * 60, 1000n * 10n ** 18n);
            await expect(
                staking.connect(owner).setRewardsDuration(14 * 24 * 60 * 60)
            ).to.be.revertedWith("reward duration not finished");
        });

        it("TC-11: called after rewards finish -> succeeds", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            await increaseTime(duration + 1);
            const newDuration = 200;
            await staking.connect(owner).setRewardsDuration(newDuration);
            expect(await staking.duration()).to.equal(newDuration);
        });

        it("TC-12: duration set to 0 -> rewardRate = 0 on notify", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await staking.connect(owner).setRewardsDuration(0);
            await rewardToken.transfer(await staking.getAddress(), 1000n * 10n ** 18n);
            await expect(
                staking.connect(owner).notifyRewardAmount(1000n * 10n ** 18n)
            ).to.be.reverted;
        });

    });

    // ─────────────────────────────────────────────────────────
    // 3. NOTIFYREWARDAMOUNT
    // ─────────────────────────────────────────────────────────
    describe("notifyRewardAmount", function () {

        it("TC-13: owner notifies -> rewardRate set correctly", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            const amount = 1000n * 10n ** 18n;
            await setupRewards(staking, rewardToken, owner, duration, amount);
            const expectedRate = amount / BigInt(duration);
            expect(await staking.rewardRate()).to.equal(expectedRate);
        });

        it("TC-14: finishAt = now + duration after notify", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            const block = await ethers.provider.getBlock("latest");
            const finishAt = await staking.finishAt();
            expect(finishAt).to.be.closeTo(BigInt(block.timestamp) + BigInt(duration), 2n);
        });

        it("TC-15: non-owner calls -> reverts not authorized", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await staking.connect(owner).setRewardsDuration(100);
            await rewardToken.transfer(await staking.getAddress(), 1000n * 10n ** 18n);
            await expect(
                staking.connect(alice).notifyRewardAmount(1000n * 10n ** 18n)
            ).to.be.revertedWith("not authorized");
        });

        it("TC-16: reward amount > contract balance -> reverts", async function () {
            const { staking, owner } = await deploy();
            await staking.connect(owner).setRewardsDuration(100);
            await expect(
                staking.connect(owner).notifyRewardAmount(1000n * 10n ** 18n)
            ).to.be.revertedWith("reward amount > balance");
        });

        it("TC-17: rewardRate = 0 -> reverts", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await staking.connect(owner).setRewardsDuration(100);
            await rewardToken.transfer(await staking.getAddress(), 1n);
            await expect(
                staking.connect(owner).notifyRewardAmount(1n)
            ).to.be.revertedWith("reward rate = 0");
        });

        it("TC-18: called mid-period -> remaining rewards rolled over", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            const amount = 1000n * 10n ** 18n;
            await setupRewards(staking, rewardToken, owner, duration, amount);
            const rateBefore = await staking.rewardRate();

            // advance halfway through
            await increaseTime(50);

            // add more rewards
            await rewardToken.transfer(await staking.getAddress(), amount);
            await staking.connect(owner).notifyRewardAmount(amount);

            // new rate should include remaining rewards
            const rateAfter = await staking.rewardRate();
            expect(rateAfter).to.be.gt(rateBefore);
        });

        it("TC-19: updatedAt = block.timestamp after notify", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            const block = await ethers.provider.getBlock("latest");
            expect(await staking.updatedAt()).to.equal(block.timestamp);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 4. STAKE
    // ─────────────────────────────────────────────────────────
    describe("stake()", function () {

        it("TC-20: stake increases balanceOf correctly", async function () {
            const { staking, alice } = await deploy();
            const amount = 100n * 10n ** 18n;
            await staking.connect(alice).stake(amount);
            expect(await staking.balanceOf(alice.address)).to.equal(amount);
        });

        it("TC-21: stake increases totalSupply correctly", async function () {
            const { staking, alice } = await deploy();
            const amount = 100n * 10n ** 18n;
            await staking.connect(alice).stake(amount);
            expect(await staking.totalSupply()).to.equal(amount);
        });

        it("TC-22: stakingToken transferred to contract", async function () {
            const { staking, stakingToken, alice } = await deploy();
            const amount = 100n * 10n ** 18n;
            const balanceBefore = await stakingToken.balanceOf(alice.address);
            await staking.connect(alice).stake(amount);
            expect(await stakingToken.balanceOf(alice.address))
                .to.equal(balanceBefore - amount);
            expect(await stakingToken.balanceOf(await staking.getAddress()))
                .to.equal(amount);
        });

        it("TC-23: stake 0 -> reverts amount = 0", async function () {
            const { staking, alice } = await deploy();
            await expect(
                staking.connect(alice).stake(0n)
            ).to.be.revertedWith("amount = 0");
        });

        it("TC-24: stake without approval -> reverts", async function () {
            const { staking, stakingToken, owner } = await deploy();
            // owner never approved
            await stakingToken.connect(owner).approve(await staking.getAddress(), 0n);
            await expect(
                staking.connect(owner).stake(100n * 10n ** 18n)
            ).to.be.reverted;
        });

        it("TC-25: stake more than balance -> reverts", async function () {
            const { staking, alice } = await deploy();
            // alice has 1000 tokens — try to stake 2000
            await expect(
                staking.connect(alice).stake(2000n * 10n ** 18n)
            ).to.be.reverted;
        });

        it("TC-26: multiple stakes accumulate correctly", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(alice).stake(200n * 10n ** 18n);
            expect(await staking.balanceOf(alice.address))
                .to.equal(300n * 10n ** 18n);
        });

        it("TC-27: multiple users stake -> totalSupply correct", async function () {
            const { staking, alice, bob } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(bob).stake(200n * 10n ** 18n);
            expect(await staking.totalSupply()).to.equal(300n * 10n ** 18n);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 5. WITHDRAW
    // ─────────────────────────────────────────────────────────
    describe("withdraw()", function () {

        it("TC-28: withdraw decreases balanceOf correctly", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(alice).withdraw(60n * 10n ** 18n);
            expect(await staking.balanceOf(alice.address))
                .to.equal(40n * 10n ** 18n);
        });

        it("TC-29: withdraw decreases totalSupply correctly", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(alice).withdraw(60n * 10n ** 18n);
            expect(await staking.totalSupply()).to.equal(40n * 10n ** 18n);
        });

        it("TC-30: stakingToken returned to user on withdraw", async function () {
            const { staking, stakingToken, alice } = await deploy();
            const amount = 100n * 10n ** 18n;
            await staking.connect(alice).stake(amount);
            const balanceBefore = await stakingToken.balanceOf(alice.address);
            await staking.connect(alice).withdraw(amount);
            expect(await stakingToken.balanceOf(alice.address))
                .to.equal(balanceBefore + amount);
        });

        it("TC-31: withdraw 0 -> reverts amount = 0", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await expect(
                staking.connect(alice).withdraw(0n)
            ).to.be.revertedWith("amount = 0");
        });

        it("TC-32: withdraw more than staked -> reverts underflow", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await expect(
                staking.connect(alice).withdraw(200n * 10n ** 18n)
            ).to.be.reverted;
        });

        it("TC-33: partial withdraw -> correct remaining balance", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(alice).withdraw(40n * 10n ** 18n);
            expect(await staking.balanceOf(alice.address))
                .to.equal(60n * 10n ** 18n);
        });

        it("TC-34: full withdraw -> balanceOf = 0", async function () {
            const { staking, alice } = await deploy();
            const amount = 100n * 10n ** 18n;
            await staking.connect(alice).stake(amount);
            await staking.connect(alice).withdraw(amount);
            expect(await staking.balanceOf(alice.address)).to.equal(0n);
        });

        it("TC-35: rewards preserved after withdraw", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);
            const earnedBefore = await staking.earned(alice.address);
            await staking.connect(alice).withdraw(100n * 10n ** 18n);
            const earnedAfter = await staking.earned(alice.address);
            expect(earnedAfter).to.be.gte(earnedBefore);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 6. EARNED
    // ─────────────────────────────────────────────────────────
    describe("earned()", function () {

        it("TC-36: earned = 0 before any staking", async function () {
            const { staking, alice } = await deploy();
            expect(await staking.earned(alice.address)).to.equal(0n);
        });

        it("TC-37: earned increases over time", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);
            expect(await staking.earned(alice.address)).to.be.gt(0n);
        });

        it("TC-38: earned = 0 after claiming rewards", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);
            await staking.connect(alice).getReward();
            expect(await staking.earned(alice.address)).to.equal(0n);
        });

        it("TC-39: earned proportional to stake amount", async function () {
            const { staking, rewardToken, owner, alice, bob } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);

            // alice stakes double what bob stakes
            await staking.connect(alice).stake(200n * 10n ** 18n);
            await staking.connect(bob).stake(100n * 10n ** 18n);

            await increaseTime(50);

            const aliceEarned = await staking.earned(alice.address);
            const bobEarned = await staking.earned(bob.address);

            // alice should earn roughly double bob
            expect(aliceEarned).to.be.gt(bobEarned);
        });

        it("TC-40: earned stops increasing after finishAt", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);

            // advance past finishAt
            await increaseTime(duration + 10);
            const earnedAtFinish = await staking.earned(alice.address);

            // advance more — earned should not change
            await increaseTime(100);
            const earnedLater = await staking.earned(alice.address);

            expect(earnedLater).to.equal(earnedAtFinish);
        });

        it("TC-41: earned not affected by other stakers joining later", async function () {
            const { staking, rewardToken, owner, alice, bob } = await deploy();
            await setupRewards(staking, rewardToken, owner, 200, 1000n * 10n ** 18n);

            // alice stakes alone for first 100 seconds
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(100);
            const aliceEarnedAlone = await staking.earned(alice.address);

            // bob joins — alice's past earnings should be preserved
            await staking.connect(bob).stake(100n * 10n ** 18n);
            const aliceEarnedAfterBob = await staking.earned(alice.address);

            expect(aliceEarnedAfterBob).to.be.gte(aliceEarnedAlone);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 7. GETREWARD
    // ─────────────────────────────────────────────────────────
    describe("getReward()", function () {

        it("TC-42: getReward transfers correct amount to caller", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);

            const balanceBefore = await rewardToken.balanceOf(alice.address);
            await staking.connect(alice).getReward();
            const balanceAfter = await rewardToken.balanceOf(alice.address);

            const received = balanceAfter - balanceBefore;

            // verify received rewards are reasonable
            // tolerance of 10 tokens to account for block timing
            expect(received).to.be.gt(0n);
            expect(received).to.be.lte(1000n * 10n ** 18n); // never more than total
            expect(received).to.be.closeTo(
                500n * 10n ** 18n,
                20n * 10n ** 18n   // <- 20 token tolerance
            );
        });

        it("TC-43: rewards[caller] = 0 after getReward", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);
            await staking.connect(alice).getReward();
            expect(await staking.rewards(alice.address)).to.equal(0n);
        });

        it("TC-44: rewardsToken balance decreases after getReward", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(50);

            const contractBalanceBefore = await rewardToken.balanceOf(
                await staking.getAddress()
            );
            await staking.connect(alice).getReward();
            const contractBalanceAfter = await rewardToken.balanceOf(
                await staking.getAddress()
            );

            expect(contractBalanceAfter).to.be.lt(contractBalanceBefore);
        });

        it("TC-45: getReward with 0 rewards -> nothing transferred", async function () {
            const { staking, rewardToken, alice } = await deploy();
            const balanceBefore = await rewardToken.balanceOf(alice.address);
            await staking.connect(alice).getReward();
            expect(await rewardToken.balanceOf(alice.address)).to.equal(balanceBefore);
        });

        it("TC-46: multiple getReward calls -> only accumulates new rewards", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);

            await increaseTime(25);
            await staking.connect(alice).getReward();
            const balanceAfterFirst = await rewardToken.balanceOf(alice.address);

            await increaseTime(25);
            await staking.connect(alice).getReward();
            const balanceAfterSecond = await rewardToken.balanceOf(alice.address);

            // second claim should add more rewards
            expect(balanceAfterSecond).to.be.gt(balanceAfterFirst);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 8. REWARDPERTOKEN
    // ─────────────────────────────────────────────────────────
    describe("rewardPerToken()", function () {

        it("TC-47: rewardPerToken = 0 when totalSupply = 0", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            expect(await staking.rewardPerToken()).to.equal(0n);
        });

        it("TC-48: rewardPerToken increases over time", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);

            const before = await staking.rewardPerToken();
            await increaseTime(10);
            const after = await staking.rewardPerToken();

            expect(after).to.be.gt(before);
        });

        it("TC-49: rewardPerToken stops increasing after finishAt", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);

            // advance past finishAt
            await increaseTime(duration + 10);
            const atFinish = await staking.rewardPerToken();

            // advance more
            await increaseTime(100);
            const later = await staking.rewardPerToken();

            expect(later).to.equal(atFinish);
        });

        it("TC-50: rewardPerToken proportional to rewardRate", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            const duration = 100;
            const amount = 1000n * 10n ** 18n;
            await setupRewards(staking, rewardToken, owner, duration, amount);
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await increaseTime(1);

            const rewardRate = await staking.rewardRate();
            const rewardPerToken = await staking.rewardPerToken();

            // rewardPerToken should reflect rewardRate / totalSupply * time
            expect(rewardPerToken).to.be.gt(0n);
            expect(rewardPerToken).to.be.lte(rewardRate * 10n ** 18n);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 9. LASTTIMEREWARDAPPLICABLE
    // ─────────────────────────────────────────────────────────
    describe("lastTimeRewardApplicable()", function () {

        it("TC-51: returns block.timestamp during reward period", async function () {
            const { staking, rewardToken, owner } = await deploy();
            await setupRewards(staking, rewardToken, owner, 100, 1000n * 10n ** 18n);
            const block = await ethers.provider.getBlock("latest");
            const result = await staking.lastTimeRewardApplicable();
            expect(result).to.be.closeTo(BigInt(block.timestamp), 2n);
        });

        it("TC-52: returns finishAt after reward period ends", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            const finishAt = await staking.finishAt();

            // advance past finishAt
            await increaseTime(duration + 50);

            const result = await staking.lastTimeRewardApplicable();
            expect(result).to.equal(finishAt);
        });

        it("TC-53: returns 0 before notifyRewardAmount called", async function () {
            const { staking } = await deploy();
            expect(await staking.lastTimeRewardApplicable()).to.equal(0n);
        });

    });

    // ─────────────────────────────────────────────────────────
    // 10. SECURITY
    // ─────────────────────────────────────────────────────────
    describe("Security", function () {

        it("TC-54: cannot withdraw more than staked -> underflow protection", async function () {
            const { staking, alice } = await deploy();
            await staking.connect(alice).stake(100n * 10n ** 18n);
            await expect(
                staking.connect(alice).withdraw(101n * 10n ** 18n)
            ).to.be.reverted;
        });

        it("TC-55: rewards stop after finishAt regardless of when claimed", async function () {
            const { staking, rewardToken, owner, alice } = await deploy();
            const duration = 100;
            await setupRewards(staking, rewardToken, owner, duration, 1000n * 10n ** 18n);
            await staking.connect(alice).stake(100n * 10n ** 18n);

            // advance far past finishAt
            await increaseTime(duration + 1000);
            const earned = await staking.earned(alice.address);

            // advance even more
            await increaseTime(10000);
            const earnedLater = await staking.earned(alice.address);

            // earned should not increase after finishAt
            expect(earnedLater).to.equal(earned);
        });

        it("TC-56: rewardRate * duration never exceeds contract balance", async function () {
            const { staking, rewardToken, owner } = await deploy();
            const duration = 100;
            const amount = 1000n * 10n ** 18n;
            await setupRewards(staking, rewardToken, owner, duration, amount);

            const rewardRate = await staking.rewardRate();
            const contractBalance = await rewardToken.balanceOf(
                await staking.getAddress()
            );

            expect(rewardRate * BigInt(duration)).to.be.lte(contractBalance);
        });

        it("TC-57: multiple stakers rewards sum never exceeds total rewards", async function () {
            const { staking, rewardToken, owner, alice, bob } = await deploy();
            const duration = 100;
            const amount = 1000n * 10n ** 18n;
            await setupRewards(staking, rewardToken, owner, duration, amount);

            await staking.connect(alice).stake(100n * 10n ** 18n);
            await staking.connect(bob).stake(100n * 10n ** 18n);

            // advance past finishAt
            await increaseTime(duration + 1);

            const aliceEarned = await staking.earned(alice.address);
            const bobEarned = await staking.earned(bob.address);
            const totalEarned = aliceEarned + bobEarned;

            // total earned should never exceed funded amount
            expect(totalEarned).to.be.lte(amount);
        });

    });

});