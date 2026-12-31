import BigNumber from "bignumber.js";
import { HashMap, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import {
  ConfidentialTokenBalanceKey,
  type RevealedBalances,
} from "../../../../src/domain/earn/confidential-balance.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { Token } from "../../../../src/domain/token/token.ts";
import {
  canEnterPosition,
  emptyPositionEnterForm,
  type PositionEnterForm,
  type PositionEnterInput,
  positionEnter,
} from "../../../../src/features/position-details/model/position-enter.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const { address } = connectedWallet();
const { cUsdc, usdc } = confidentialFixture;
// The live API lists both the underlying and its confidential wrapper.
const vault = confidentialYieldFixture({ inputTokens: [usdc, cUsdc] });
const wrapper = Schema.decodeSync(Token)(cUsdc);

const eth = {
  decimals: 18,
  name: "Ethereum",
  network: "ethereum",
  symbol: "ETH",
} as const;
const steth = {
  ...eth,
  address: "0xae7ab96520de3a18e5e111b5eaab095312d7fe84",
  name: "Lido Staked ETH",
  symbol: "stETH",
} as const;
/** As the API describes it: ETH enters, and its own token is what it pays out. */
const lido = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  inputTokens: [eth],
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    entryLimits: { maximum: null, minimum: "0.001", subsequentMinimum: null },
    gasFeeToken: eth,
  },
  outputToken: steth,
  providerId: "lido",
  token: steth,
  tokens: [
    steth,
    {
      ...eth,
      address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0",
      name: "Wrapped stETH",
      symbol: "wstETH",
    },
  ],
});
/** A wallet holding both, stETH the most. */
const lidoBalances = [
  { amount: "10", availableYields: [lido.id], token: eth },
  { amount: "25", availableYields: [], token: steth },
];

/** The entry as a connected wallet's position page shows it. */
const enterOf = ({
  balances = [],
  form = {},
  integration,
  queries = {},
  revealed = null,
  tokenBalances = [],
}: {
  readonly balances?: ReadonlyArray<EarnBalance>;
  readonly form?: Partial<PositionEnterForm>;
  readonly integration: EarnYieldWithProvider;
  readonly queries?: PositionEnterInput["queries"];
  readonly revealed?: RevealedBalances | null;
  readonly tokenBalances?: ReadonlyArray<typeof TokenBalance.Encoded> | null;
}) => {
  const input: PositionEnterInput = {
    integration,
    balances,
    form: { ...emptyPositionEnterForm, ...form },
    tokenBalances:
      tokenBalances === null
        ? AsyncResult.initial(true)
        : AsyncResult.success(
            Schema.decodeUnknownSync(Schema.Array(TokenBalance))(tokenBalances)
          ),
    queries: revealed
      ? { ...queries, revealed: AsyncResult.success(revealed) }
      : queries,
    wallet: walletShare({
      ...connectedWallet(),
      network:
        integration.network === "ethereum-sepolia"
          ? "ethereum-sepolia"
          : "ethereum",
    }),
    configuration: { hideGasFee: true },
    kyc: { blocking: false, loading: false },
    campaign: null,
  };
  const { entry, tokenOptions } = positionEnter(input)!;
  return { view: entry.form, tokenOptions };
};

describe("Position entry token", () => {
  it("keeps the yield token, with no picker, when the yield accepts only it", () => {
    const integration = yieldApiYieldFixture();
    const { view, tokenOptions } = enterOf({ integration });

    expect(view.token.symbol).toBe(integration.token.symbol);
    expect(tokenOptions).toHaveLength(1);
    expect(tokenOptions).toMatchObject([
      { selected: true, token: { symbol: "ETH" } },
    ]);
  });

  it("enters Lido with the ETH it takes, from the ETH balance, never its stETH", () => {
    const { view, tokenOptions } = enterOf({
      form: { amount: "1" },
      integration: lido,
      queries: {
        reserveSimulation: AsyncResult.success({
          gas: {
            amount: new BigNumber("0.01"),
            token: lido.mechanics.gasFeeToken,
          },
        }),
      },
      tokenBalances: lidoBalances,
    });

    expect(tokenOptions).toHaveLength(1);
    expect(tokenOptions).toMatchObject([
      { selected: true, token: { symbol: "ETH" } },
    ]);
    expect(tokenOptions[0]?.amount?.toFixed()).toBe("10");
    expect(view.availableAmount?.toFixed()).toBe("10");
    expect(view.minAmount?.toFixed()).toBe("0.001");
    // ETH pays the gas too, so Max leaves some.
    expect(view.fillMax).toEqual({ amount: "9.99", useMax: true });
    expect(view.maxGasReserveNote).toMatchObject({ token: { symbol: "ETH" } });
    expect(view.submission).toMatchObject({
      _tag: "StartYieldFlow",
      intake: {
        request: {
          yieldId: "ethereum-eth-lido-staking",
          arguments: { amount: "1", inputToken: "0x" },
        },
        selectedToken: { symbol: "ETH" },
      },
    });
  });

  it("falls back to an accepted token when the chosen one is not", () => {
    const { view } = enterOf({
      form: { amount: "1", token: Schema.decodeSync(Token)(steth) },
      integration: lido,
      tokenBalances: lidoBalances,
    });

    expect(view.token.symbol).toBe("ETH");
    expect(view.submission).toMatchObject({
      intake: { request: { arguments: { inputToken: "0x" } } },
    });
  });

  it("cannot enter a yield none of whose input tokens could be read", () => {
    expect(canEnterPosition(lido, [])).toBe(true);
    expect(canEnterPosition({ ...lido, inputTokens: [] }, [])).toBe(false);
  });

  const weth = {
    ...eth,
    address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    name: "Wrapped Ether",
    symbol: "WETH",
  } as const;
  const sfrxeth = {
    ...eth,
    address: "0xac3e018457b222d93114458476f3e3416abbe38f",
    name: "Staked Frax Ether",
    symbol: "sfrxETH",
  } as const;
  const ethx = {
    ...eth,
    address: "0xa35b1b31ce002fbf2058d22f30f95d405200a15b",
    name: "Stader ETHx",
    symbol: "ETHx",
  } as const;
  const sol = {
    decimals: 9,
    name: "Solana",
    network: "solana",
    symbol: "SOL",
  } as const;
  it.each([
    {
      name: "an ERC-4626 vault its asset, then the native token it wraps",
      id: "ethereum-weth-turbosteth-4626-vault",
      token: weth,
      inputTokens: [weth, eth],
      expected: ["WETH", "ETH"],
    },
    {
      name: "a restaking yield its own token first, wherever the API lists it",
      id: "ethereum-kelpdao-rseth-staking",
      token: ethx,
      inputTokens: [steth, sfrxeth, ethx],
      expected: ["ETHx", "stETH", "sfrxETH"],
    },
    {
      name: "native staking outside EVM its native token",
      id: "solana-sol-native-multivalidator-staking",
      token: sol,
      inputTokens: [sol],
      expected: ["SOL"],
    },
  ])("offers $name", ({ expected, id, inputTokens, token }) => {
    const { view, tokenOptions } = enterOf({
      integration: yieldApiYieldFixture({ id, inputTokens, token }),
    });

    expect(tokenOptions.map((option) => option.token.symbol)).toEqual(expected);
    expect(view.token.symbol).toBe(expected[0]);
  });

  it("offers the confidential wrapper beside the yield token, its balance hidden", () => {
    const { view, tokenOptions } = enterOf({ integration: vault });

    expect(view.token.symbol).toBe("USDC");
    expect(view.hiddenTokenBalance).toBe(false);
    expect(
      tokenOptions.map((option) => ({
        hiddenBalance: option.hiddenBalance,
        selected: option.selected,
        symbol: option.token.symbol,
      }))
    ).toEqual([
      { hiddenBalance: false, selected: true, symbol: "USDC" },
      { hiddenBalance: true, selected: false, symbol: "cUSDC" },
    ]);
  });

  // Symbols differ between the Yield API and the wallet scan (WBTC, wBTC).
  const wbtc = {
    address: "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599",
    decimals: 8,
    name: "Wrapped Bitcoin",
    network: "ethereum-sepolia" as const,
    symbol: "wBTC",
  };
  const scannedWbtc = {
    ...wbtc,
    address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    name: "Wrapped BTC",
    symbol: "WBTC",
  };
  it.each([
    {
      name: "reads a scanned token's balance by contract when its symbol differs",
      scannedToken: scannedWbtc,
      expectedAmount: "0.00000609",
    },
    {
      name: "does not read another contract with the same symbol",
      scannedToken: {
        ...wbtc,
        address: "0x0000000000000000000000000000000000000001",
      },
      expectedAmount: "0",
    },
    {
      name: "does not read the same address on another network",
      scannedToken: { ...scannedWbtc, network: "base" as const },
      expectedAmount: "0",
    },
  ])("$name", ({ scannedToken, expectedAmount }) => {
    const integration = yieldApiYieldFixture({
      id: "ethereum-wbtc-dbit-makina-vault",
      token: wbtc,
      inputTokens: [wbtc],
    });
    const { view, tokenOptions } = enterOf({
      integration,
      tokenBalances: [
        {
          amount: "0.00000609",
          availableYields: [integration.id],
          token: scannedToken,
        },
      ],
    });

    expect(view.availableAmount?.toFixed()).toBe(expectedAmount);
    expect(tokenOptions[0]?.amount?.toFixed()).toBe(expectedAmount);
  });

  it("enters with the confidential wrapper once its owner revealed its balance, masked again once hidden", () => {
    const masked = enterOf({
      form: { token: wrapper },
      integration: vault,
    }).view;
    expect(masked).toMatchObject({
      maxAmount: null,
      hiddenTokenBalance: true,
      revealedTokenBalance: false,
      availableAmount: null,
      token: { symbol: "cUSDC" },
    });

    const revealed = enterOf({
      form: { amount: "2", token: wrapper },
      integration: vault,
      // This unrelated public scan knows nothing about the confidential amount.
      tokenBalances: null,
      revealed: {
        handles: new Map(),
        tokenBalances: HashMap.make([
          new ConfidentialTokenBalanceKey({ owner: address, token: wrapper }),
          5_000_000n,
        ]),
      },
    }).view;
    expect(revealed).toMatchObject({
      hiddenTokenBalance: false,
      revealedTokenBalance: true,
      submission: {
        _tag: "StartYieldFlow",
        intake: {
          request: { arguments: { inputToken: cUsdc.address } },
          selectedToken: { symbol: "cUSDC" },
        },
      },
    });
    expect(revealed.availableAmount?.toFixed()).toBe("5");
    expect(revealed.fillMax).toEqual({ amount: "5", useMax: true });
  });
});

describe("Position entry validators", () => {
  it("stakes more with the validator that holds the position", () => {
    const integration = yieldApiYieldFixture({
      mechanics: {
        ...yieldApiYieldDtoFixture().mechanics,
        arguments: {
          enter: {
            fields: [
              {
                label: "Amount",
                name: "amount",
                required: true,
                type: "string",
              },
              {
                label: "Validator",
                name: "validatorAddress",
                required: true,
                type: "string",
              },
            ],
          },
        },
        requiresValidatorSelection: true,
      },
    });
    const positionValidator = yieldApiValidatorFixture({
      address: "0x2222222222222222222222222222222222222222",
      name: "Position validator",
    });
    const { view } = enterOf({
      balances: [
        Schema.decodeSync(EarnBalance)(
          yieldBalanceFixture({
            token: integration.token,
            validator: positionValidator,
          })
        ),
      ],
      form: { amount: "1" },
      integration,
      tokenBalances: [
        {
          amount: "10",
          availableYields: [integration.id],
          token: integration.token,
        },
      ],
    });

    expect(view.submission).toMatchObject({
      _tag: "StartYieldFlow",
      intake: {
        request: { arguments: { validatorAddress: positionValidator.address } },
      },
    });
  });
});

describe("Position entry submission", () => {
  it("prepares the entry Review previews once the amount is usable", () => {
    const integration = yieldApiYieldFixture();
    const { view } = enterOf({
      form: { amount: "1" },
      integration,
      tokenBalances: [
        {
          amount: "10",
          availableYields: [integration.id],
          token: integration.token,
        },
      ],
    });

    expect(view.cta).toMatchObject({ _tag: "Submit", disabled: false });
    expect(view.submission).toMatchObject({
      _tag: "StartYieldFlow",
      intake: {
        request: { yieldId: integration.id, arguments: { amount: "1" } },
        selectedToken: { symbol: integration.token.symbol },
      },
    });
  });
});
