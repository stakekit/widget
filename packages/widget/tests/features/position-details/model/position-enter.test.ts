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

/** The entry as a connected wallet's position page shows it. */
const enterOf = ({
  balances = [],
  form = {},
  integration,
  revealed = null,
  tokenBalances = [],
}: {
  readonly balances?: ReadonlyArray<EarnBalance>;
  readonly form?: Partial<PositionEnterForm>;
  readonly integration: EarnYieldWithProvider;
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
    queries: revealed ? { revealed: AsyncResult.success(revealed) } : {},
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
  const { entry, tokenOptions } = positionEnter(input);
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
