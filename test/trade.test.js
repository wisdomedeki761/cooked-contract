const { expect } = require("chai");
const { Wallet } = require("ethers");
const { parseWalletKeys } = require("../scripts/trade");

describe("batch trader wallet validation", function () {
  it("accepts up to 100 distinct wallet keys", function () {
    const keys = Array.from({ length: 100 }, () =>
      Wallet.createRandom().privateKey
    );

    expect(parseWalletKeys(keys.join(",")).length).to.equal(100);
  });

  it("rejects more than 100 wallet keys", function () {
    const keys = Array.from({ length: 101 }, () =>
      Wallet.createRandom().privateKey
    );

    expect(() => parseWalletKeys(keys.join(","))).to.throw(
      "At most 100 wallet keys are allowed"
    );
  });

  it("rejects duplicate wallets", function () {
    const key = Wallet.createRandom().privateKey;

    expect(() => parseWalletKeys(`${key},${key}`)).to.throw(
      "duplicate wallet addresses"
    );
  });
});
