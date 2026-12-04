import { describe, expect, it } from "@effect/vitest";
import type { RawEthereumTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";

import type { Network } from "../../../src/domain/network/network";
import { convertEvmLedgerTransaction } from "../../../src/services/wallet/internal/adapters/ledger/evm-ledger-transaction";

// Built by the backend's flag-off construction code (`ethers` populateTransaction
// + `cleanEvmTransaction` + `bigIntReplacer`, as yield-api serves them) with
// fixed gas: ethena-usde-staking approve/stake/unstake/claim on ethereum,
// aave-v3 supply on polygon (EIP-1559 quote), bsc-bnb-native-staking delegate
// on binance (legacy quote), and core Lido `buildTransactionObject` stake with
// no priority fee (decimal-string quantities, zero tip).
const payload = {
  "eth-approve":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0xfde8","to":"0x4c9edd5852cd905f086c759e8383e09bff1e68b3","data":"0x095ea7b30000000000000000000000009d39a5de30e57443bff2a8307a4256c8797a34970000000000000000000000000000000000000000000000056bc75e2d63100000","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":1}',
  "eth-stake":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x01d4c0","to":"0x9D39A5DE30e57443BfF2A8307A4256c8797A3497","data":"0x6e553f650000000000000000000000000000000000000000000000056bc75e2d631000000000000000000000000000008ba1f109551bd432803012645ac136ddd64dba72","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":1}',
  "eth-unstake":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x0249f0","to":"0x9D39A5DE30e57443BfF2A8307A4256c8797A3497","data":"0x9343d9e10000000000000000000000000000000000000000000000056bc75e2d63100000","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":1}',
  "eth-claim":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x01adb0","to":"0x9D39A5DE30e57443BfF2A8307A4256c8797A3497","data":"0xf2888dbb0000000000000000000000008ba1f109551bd432803012645ac136ddd64dba72","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":1}',
  "polygon-supply":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x03d090","to":"0x794a61358D6845594F94dc1DB02A252b5b4814aD","data":"0x617ba0370000000000000000000000003c499c542cef5e3811e1192ce70d8cc03d5c33590000000000000000000000000000000000000000000000000000000002faf0800000000000000000000000008ba1f109551bd432803012645ac136ddd64dba720000000000000000000000000000000000000000000000000000000000000000","nonce":7,"type":2,"maxFeePerGas":"0x06fc23ac00","maxPriorityFeePerGas":"0x59682f00","chainId":137}',
  "bsc-delegate":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","gasLimit":"0x055730","value":"0x0de0b6b3a7640000","to":"0x0000000000000000000000000000000000002002","data":"0x982ef0a7000000000000000000000000343da7ff0446247ca47aa41e2a25c5bbb230ed0a0000000000000000000000000000000000000000000000000000000000000000","nonce":7,"type":0,"chainId":56,"gasPrice":"0x3b9aca00"}',
  "lido-zero-tip":
    '{"from":"0x8ba1f109551bD432803012645Ac136ddd64DBA72","to":"0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84","data":"0xa1903eab000000000000000000000000371240e80bf84ec2ba8b55ae2fd0b467b16db2be","value":"1000000000000000000","gasLimit":"95000","nonce":7,"chainId":1,"maxFeePerGas":"20000000000","maxPriorityFeePerGas":"0","type":2}',
} as const;

const convert = (network: Network, unsignedTransaction: string) =>
  convertEvmLedgerTransaction({ network, unsignedTransaction });

const user = "8ba1f109551bd432803012645ac136ddd64dba72";
const amount =
  "0000000000000000000000000000000000000000000000056bc75e2d63100000";
const ethereumFees = {
  maxFeePerGas: "30000000000",
  maxPriorityFeePerGas: "1500000000",
};

describe("convertEvmLedgerTransaction", () => {
  it("maps an ERC-20 approval to a zero-amount call on the token", () => {
    expect(convert("ethereum", payload["eth-approve"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "0",
        recipient: "0x4c9edd5852cd905f086c759e8383e09bff1e68b3",
        data: `095ea7b30000000000000000000000009d39a5de30e57443bff2a8307a4256c8797a3497${amount}`,
        gasLimit: "65000",
        ...ethereumFees,
      } satisfies RawEthereumTransaction)
    );
  });

  it("maps a stake deposit with the payload's EIP-1559 fees", () => {
    expect(convert("ethereum", payload["eth-stake"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "0",
        recipient: "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497",
        data: `6e553f65${amount}000000000000000000000000${user}`,
        gasLimit: "120000",
        ...ethereumFees,
      } satisfies RawEthereumTransaction)
    );
  });

  it("maps an unstake request", () => {
    expect(convert("ethereum", payload["eth-unstake"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "0",
        recipient: "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497",
        data: `9343d9e1${amount}`,
        gasLimit: "150000",
        ...ethereumFees,
      } satisfies RawEthereumTransaction)
    );
  });

  it("maps a claim", () => {
    expect(convert("ethereum", payload["eth-claim"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "0",
        recipient: "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497",
        data: `f2888dbb000000000000000000000000${user}`,
        gasLimit: "110000",
        ...ethereumFees,
      } satisfies RawEthereumTransaction)
    );
  });

  it("forwards a zero priority fee instead of dropping the EIP-1559 fees", () => {
    expect(convert("ethereum", payload["lido-zero-tip"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "1000000000000000000",
        recipient: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84",
        data: "a1903eab000000000000000000000000371240e80bf84ec2ba8b55ae2fd0b467b16db2be",
        gasLimit: "95000",
        maxFeePerGas: "20000000000",
        maxPriorityFeePerGas: "0",
      } satisfies RawEthereumTransaction)
    );
  });

  it("omits EIP-1559 fees on polygon so Ledger Live estimates them", () => {
    expect(convert("polygon", payload["polygon-supply"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "0",
        recipient: "0x794a61358D6845594F94dc1DB02A252b5b4814aD",
        data: `617ba0370000000000000000000000003c499c542cef5e3811e1192ce70d8cc03d5c33590000000000000000000000000000000000000000000000000000000002faf080000000000000000000000000${user}0000000000000000000000000000000000000000000000000000000000000000`,
        gasLimit: "250000",
      } satisfies RawEthereumTransaction)
    );
  });

  it("forwards a legacy gas price and native value", () => {
    expect(convert("binance", payload["bsc-delegate"])).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "1000000000000000000",
        recipient: "0x0000000000000000000000000000000000002002",
        data: "982ef0a7000000000000000000000000343da7ff0446247ca47aa41e2a25c5bbb230ed0a0000000000000000000000000000000000000000000000000000000000000000",
        gasLimit: "350000",
        gasPrice: "1000000000",
      } satisfies RawEthereumTransaction)
    );
  });

  it("never forwards a zero gas price", () => {
    const zeroGasPrice = JSON.stringify({
      ...JSON.parse(payload["bsc-delegate"]),
      gasPrice: "0",
    });

    expect(convert("binance", zeroGasPrice)).toEqual(
      Result.succeed({
        family: "ethereum",
        amount: "1000000000000000000",
        recipient: "0x0000000000000000000000000000000000002002",
        data: "982ef0a7000000000000000000000000343da7ff0446247ca47aa41e2a25c5bbb230ed0a0000000000000000000000000000000000000000000000000000000000000000",
        gasLimit: "350000",
      } satisfies RawEthereumTransaction)
    );
  });

  it("refuses a payload built for another chain", () => {
    expect(Result.isFailure(convert("polygon", payload["eth-stake"]))).toBe(
      true
    );
  });

  it("refuses a payload without a recipient", () => {
    const { to: _to, ...withoutTo } = JSON.parse(payload["eth-stake"]);

    expect(
      Result.isFailure(convert("ethereum", JSON.stringify(withoutTo)))
    ).toBe(true);
  });

  it("refuses celo, whose Ledger Live accounts are not ethereum family", () => {
    expect(Result.isFailure(convert("celo", payload["eth-stake"]))).toBe(true);
  });

  it("refuses a non-EVM network", () => {
    expect(Result.isFailure(convert("solana", payload["eth-stake"]))).toBe(
      true
    );
  });

  it.each([
    ["an EIP-2930 type", { type: 1 }],
    ["an EIP-4844 type", { type: 3 }],
    ["an EIP-7702 type", { type: 4 }],
  ])("refuses %s, which Ledger Live cannot reproduce", (_, fields) => {
    const otherType = JSON.stringify({
      ...JSON.parse(payload["eth-stake"]),
      ...fields,
    });

    expect(Result.isFailure(convert("ethereum", otherType))).toBe(true);
  });

  it.each([
    [
      "an access list",
      {
        accessList: [
          {
            address: "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497",
            storageKeys: [],
          },
        ],
      },
    ],
    [
      "an authorization list",
      {
        authorizationList: [
          {
            address: "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497",
            chainId: 1,
            nonce: 0,
          },
        ],
      },
    ],
    ["a blob fee", { maxFeePerBlobGas: "0x01" }],
    [
      "blob hashes",
      {
        blobVersionedHashes: [
          "0x0100000000000000000000000000000000000000000000000000000000000000",
        ],
      },
    ],
    ["blobs", { blobs: ["0x00"] }],
  ])("refuses a payload with %s, which Ledger Live would drop", (_, fields) => {
    const extended = JSON.stringify({
      ...JSON.parse(payload["eth-stake"]),
      ...fields,
    });

    expect(Result.isFailure(convert("ethereum", extended))).toBe(true);
  });

  it("accepts empty or null access and authorization lists", () => {
    const emptyLists = JSON.stringify({
      ...JSON.parse(payload["eth-stake"]),
      accessList: [],
      authorizationList: null,
    });

    expect(convert("ethereum", emptyLists)).toEqual(
      convert("ethereum", payload["eth-stake"])
    );
  });
});
