import BigNumber from "bignumber.js";
import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import { EarnBalance } from "../../../../src/domain/earn/balance.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import {
  TokenAddress,
  WalletAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import { toPositionBalancesByType } from "../../../../src/domain/portfolio/positions.ts";
import { resolvePositionDetailsExitReceiveTokenSelection } from "../../../../src/features/position-details/model/exit-receive-token.ts";
import { resolvePositionDetailsExitSubmission } from "../../../../src/features/position-details/model/flow-actions.ts";
import {
  emptyPositionExitForm,
  type PositionExitForm,
  positionExit,
} from "../../../../src/features/position-details/model/position-exit.ts";
import { exitReviewIntake } from "../../../../src/features/position-details/model/review-intakes.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";

const address = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);
const usdsAddress = Schema.decodeSync(TokenAddress)(
  "0xdC035D45d973E3EC169d2276DDab16f1e407384F"
);
const usdcAddress = Schema.decodeSync(TokenAddress)(
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
);
const baseDto = yieldApiYieldDtoFixture();
const usdsToken = {
  ...baseDto.token,
  address: usdsAddress,
  name: "USDS",
  symbol: "USDS",
};
const usdcToken = {
  ...baseDto.token,
  address: usdcAddress,
  name: "USD Coin",
  symbol: "USDC",
};
const skySavingsRateFields = {
  inputTokens: [usdsToken, usdcToken],
  outputToken: {
    ...baseDto.token,
    address: "0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD",
    name: "Savings USDS",
    symbol: "sUSDS",
  },
  providerId: "sky",
  token: usdsToken,
  tokens: [usdsToken],
} as const;
const yieldId =
  "ethereum-usds-susds-0xa3931d71877c0e7a3148cb7eb4463524fec27fbd-4626-vault";

type ExitField = NonNullable<
  NonNullable<typeof baseDto.mechanics.arguments>["exit"]
>["fields"][number];

/** The Sky Savings Rate vault, its exit taking `exitFields`. */
const skyYield = (exitFields: ReadonlyArray<ExitField> = []) =>
  yieldApiYieldFixture({
    ...skySavingsRateFields,
    id: yieldId,
    metadata: { ...baseDto.metadata, supportedStandards: ["ERC4626"] },
    mechanics: {
      ...baseDto.mechanics,
      arguments: {
        ...baseDto.mechanics.arguments,
        exit: { fields: [...exitFields] },
      },
    },
  });

const amountField = (limits: { maximum?: string; minimum?: string } = {}) =>
  ({
    label: "Amount",
    name: "amount",
    required: true,
    type: "string",
    ...limits,
  }) as const;

const outputTokenField = (options: ReadonlyArray<string>, required: boolean) =>
  ({
    label: "Output Token",
    name: "outputToken",
    options: [...options],
    required,
    type: "string",
  }) as const;

const balanceOf = (
  overrides: Partial<typeof EarnBalance.Encoded> = {},
  integration = skyYield()
) =>
  Schema.decodeSync(EarnBalance)(
    yieldBalanceFixture({
      address,
      amount: "1",
      token: integration.token,
      ...overrides,
    })
  );

/** The exit form as the page shows it for the wallet holding `balances`. */
const exitOf = ({
  balances,
  form = {},
  integration,
  upToDate = true,
}: {
  readonly balances?: ReadonlyArray<EarnBalance>;
  readonly form?: Partial<PositionExitForm>;
  readonly integration: EarnYieldWithProvider;
  readonly upToDate?: boolean;
}) =>
  positionExit({
    balancesByType: toPositionBalancesByType(
      balances ?? [balanceOf({}, integration)]
    ),
    form: { ...emptyPositionExitForm, ...form },
    integration,
    kycBlocking: false,
    upToDate,
    wallet: { address, additionalAddresses: null },
  });

/** The arguments of the exit the form submits, and the intake Review gets. */
const started = (exit: ReturnType<typeof exitOf>) => {
  if (exit?.submission._tag !== "Start") throw new Error("Expected a Start");
  return {
    arguments: exit.submission.prepared.request.arguments,
    intake: exitReviewIntake({
      balances: [],
      network: "ethereum",
      receiveToken: exit.receiveToken,
      request: exit.submission.prepared.request,
      unstakeToken: exit.submission.token,
    }),
  };
};

describe("Position exit form", () => {
  it("keeps an untouched exit amount neutral, disabled with its reason", () => {
    const integration = skyYield([
      amountField({ maximum: "10", minimum: "1" }),
    ]);
    const at = (form: Partial<PositionExitForm>) =>
      exitOf({ form, integration });

    expect(at({})).toMatchObject({
      amountError: false,
      blocker: "EnterAmount",
      disabled: true,
      limitError: false,
    });
    expect(at({ amount: "0.5" })).toMatchObject({
      amountError: true,
      greaterThanAvailable: false,
      blocker: "BelowMinimum",
      disabled: true,
      limitError: true,
    });
    expect(at({ amount: "0" })).toMatchObject({
      amountError: false,
      blocker: "EnterAmount",
      limitError: false,
    });
    expect(at({ amount: "0", submitted: true })).toMatchObject({
      amountError: true,
      disabled: true,
      limitError: true,
      submission: { _tag: "Invalid" },
    });
  });

  it("flags an amount above the position balance and blocks its submission", () => {
    const integration = skyYield([amountField()]);

    expect(exitOf({ form: { amount: "2" }, integration })).toMatchObject({
      amountError: true,
      greaterThanAvailable: true,
      blocker: "InsufficientBalance",
      disabled: true,
    });
    expect(exitOf({ form: { amount: "0.5" }, integration })).toMatchObject({
      amountError: false,
      greaterThanAvailable: false,
      disabled: false,
    });
  });

  it("shows a Bittensor subnet's TAO minimum in the subnet's own token without blocking on it", () => {
    const alpha = {
      decimals: 9,
      name: "Alpha",
      network: "bittensor",
      symbol: "Alpha",
    } as const;
    const integration = yieldApiYieldFixture({
      id: "bittensor-subnet-staking",
      mechanics: {
        ...baseDto.mechanics,
        arguments: {
          exit: { fields: [amountField({ minimum: "0.02" })] },
        },
      },
      token: alpha,
    });
    const balances = [
      balanceOf(
        {
          amount: "100",
          token: alpha,
          type: "active",
          validator: yieldApiValidatorFixture({
            subnet: { id: 64, pricePerShare: "0.0021" },
          }),
        },
        integration
      ),
    ];
    const at = (amount: string) =>
      exitOf({ balances, form: { amount }, integration });

    // 0.02 TAO at 0.0021 TAO each is 9.5238095238…, rounded up to hold it.
    expect(at("5")?.minimum?.toFixed()).toBe("9.523809524");
    // The price can be hours old, so only the API knows the real minimum.
    expect(at("9.523809523")).toMatchObject({
      amountError: false,
      blocker: null,
      disabled: false,
      limitError: false,
      submission: { _tag: "Start" },
    });
    expect(at("101")).toMatchObject({
      blocker: "InsufficientBalance",
      submission: { _tag: "Invalid" },
    });
  });

  it("blocks a Bittensor root exit under its minimum", () => {
    const tao = {
      decimals: 9,
      name: "Bittensor",
      network: "bittensor",
      symbol: "TAO",
    } as const;
    const integration = yieldApiYieldFixture({
      id: "bittensor-native-staking",
      mechanics: {
        ...baseDto.mechanics,
        arguments: { exit: { fields: [amountField({ minimum: "0.02" })] } },
      },
      token: tao,
    });

    expect(exitOf({ form: { amount: "0.01" }, integration })).toMatchObject({
      blocker: "BelowMinimum",
      submission: { _tag: "Invalid" },
    });
  });

  it("waits for a current balance to fill Max, keeping a typed amount", () => {
    const integration = skyYield([amountField()]);
    const max = { form: { amount: "0.4", useMax: true }, integration };

    const waiting = exitOf({ ...max, upToDate: false });
    expect(waiting).toMatchObject({
      blocker: "AwaitingBalance",
      canFillMax: false,
      disabled: true,
      simulation: null,
      submission: { _tag: "Invalid" },
    });
    expect(waiting?.amount.toFixed()).toBe("0");

    const current = exitOf(max);
    expect(current).toMatchObject({ canFillMax: true, disabled: false });
    expect(current?.amount.toFixed()).toBe("1");

    const typed = exitOf({
      form: { amount: "0.4" },
      integration,
      upToDate: false,
    });
    expect(typed).toMatchObject({ canFillMax: false, disabled: false });
    expect(started(typed).arguments).toMatchObject({ amount: "0.4" });
  });

  it("never takes the whole of an old balance for an exit that must", () => {
    const integration = skyYield([
      amountField({ maximum: "-1", minimum: "-1" }),
    ]);

    expect(exitOf({ integration, upToDate: false })).toMatchObject({
      blocker: "AwaitingBalance",
      submission: { _tag: "Invalid" },
    });
    expect(exitOf({ integration })).toMatchObject({ disabled: false });
  });

  it.each([
    { name: "default USDS", selected: null, expected: usdsToken },
    { name: "selected USDC", selected: usdcAddress, expected: usdcToken },
  ])(
    "hands the $name Exit Receive Token to Review",
    ({ expected, selected }) => {
      // USDS is listed second: the Sky Savings Rate prefers it.
      const integration = skyYield([
        amountField(),
        outputTokenField([usdcAddress, usdsAddress], false),
      ]);
      const exit = exitOf({
        form: { amount: "0.4", receiveToken: selected },
        integration,
      });

      expect(exit?.receiveTokenSelection?.selected).toMatchObject({
        address: expected.address,
        symbol: expected.symbol,
      });
      expect(started(exit)).toMatchObject({
        arguments: { outputToken: expected.address },
        intake: {
          receiveToken: { address: expected.address, symbol: expected.symbol },
        },
      });
    }
  );

  const ethxAddress = "0xA35b1B31Ce002FBF2058D22F30f95D405200A15b";
  const stethAddress = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
  /** Native ETH is advertised as `"0x"`, described by the gas fee token. */
  const kelpRsethYield = () => {
    const ethx = {
      ...baseDto.token,
      address: ethxAddress,
      name: "Stader ETHx",
      symbol: "ETHx",
    };
    const steth = {
      ...baseDto.token,
      address: stethAddress,
      name: "Lido Staked ETH",
      symbol: "stETH",
    };
    const rseth = {
      ...baseDto.token,
      address: "0xA1290d69c65A6Fe4DF752f95823fae25cB99e5A7",
      name: "KelpDAO Restaked ETH",
      symbol: "rsETH",
    };
    return yieldApiYieldFixture({
      id: yieldId,
      inputTokens: [ethx, steth],
      mechanics: {
        ...baseDto.mechanics,
        arguments: {
          enter: { fields: [] },
          exit: {
            fields: [
              amountField(),
              outputTokenField(["0x", ethxAddress, stethAddress], true),
            ],
          },
        },
      },
      outputToken: rseth,
      providerId: "kelpdao",
      token: rseth,
      tokens: [ethx, steth],
    });
  };

  it.each([
    { name: "default native ETH", selected: null, expected: ["0x", "ETH"] },
    {
      name: "selected ETHx",
      selected: ethxAddress,
      expected: [ethxAddress, "ETHx"],
    },
    {
      name: "selected stETH",
      selected: stethAddress,
      expected: [stethAddress, "stETH"],
    },
  ] as const)(
    "sends the $name receive token for a KelpDAO rsETH exit",
    ({ expected: [expectedAddress, expectedSymbol], selected }) => {
      const exit = exitOf({
        form: {
          amount: "0.4",
          receiveToken:
            selected === null
              ? null
              : Schema.decodeSync(TokenAddress)(selected),
        },
        integration: kelpRsethYield(),
      });

      expect(exit?.receiveTokenSelection).toMatchObject({
        options: [
          { address: "0x", symbol: "ETH" },
          { address: ethxAddress, symbol: "ETHx" },
          { address: stethAddress, symbol: "stETH" },
        ],
        selected: { address: expectedAddress, symbol: expectedSymbol },
      });
      expect(started(exit)).toMatchObject({
        arguments: { outputToken: expectedAddress },
        intake: {
          receiveToken: { address: expectedAddress, symbol: expectedSymbol },
        },
      });
    }
  );

  it.each([
    {
      name: "Sky PSM3",
      providerId: "sky",
      share: ["0x5555555555555555555555555555555555555555", "sUSDC"],
    },
    {
      name: "Paxos",
      providerId: "paxos",
      share: ["0x6666666666666666666666666666666666666666", "USDG"],
    },
  ] as const)(
    "defaults the optional $name receive token to the first advertised option",
    ({ providerId, share: [shareAddress, shareSymbol] }) => {
      const integration = yieldApiYieldFixture({
        id: yieldId,
        inputTokens: [usdcToken, usdsToken],
        mechanics: {
          ...baseDto.mechanics,
          arguments: {
            enter: { fields: [] },
            exit: {
              fields: [
                amountField(),
                outputTokenField([usdcAddress, usdsAddress], false),
              ],
            },
          },
        },
        outputToken: {
          ...usdcToken,
          address: shareAddress,
          symbol: shareSymbol,
        },
        providerId,
        token: usdcToken,
        tokens: [usdcToken],
      });

      expect(
        started(exitOf({ form: { amount: "0.4" }, integration }))
      ).toMatchObject({
        arguments: { outputToken: usdcAddress },
        intake: { receiveToken: { address: usdcAddress, symbol: "USDC" } },
      });
    }
  );

  it.each([
    { name: "validatorAddress", type: "string" },
    { name: "validatorAddresses", type: "string" },
    { name: "subnetId", type: "number" },
  ] as const)(
    "says an exit without its required $name is unavailable, whatever is typed",
    ({ name, type }) => {
      const integration = skyYield([
        { label: name, name, required: true, type },
      ]);

      expect(exitOf({ integration })).toMatchObject({
        blocker: "Unavailable",
        disabled: true,
        submission: { _tag: "Unavailable" },
      });
    }
  );

  it("starts an exit with no receive token when the yield offers none", () => {
    const { arguments: args, intake } = started(
      exitOf({
        form: { amount: "0.4" },
        integration: skyYield([amountField()]),
      })
    );

    expect(intake.receiveToken).toBeNull();
    expect(args).not.toHaveProperty("outputToken");
  });

  it("forwards the receive token without enforcing an option count", () => {
    const integration = skyYield([outputTokenField([usdsAddress], true)]);

    expect(started(exitOf({ integration }))).toMatchObject({
      arguments: { outputToken: usdsAddress },
      intake: { receiveToken: { address: usdsAddress, symbol: "USDS" } },
    });
  });

  it("marks an untouched forced full-balance exit as useMaxAmount", () => {
    const integration = skyYield([
      amountField({ maximum: "-1", minimum: "-1" }),
    ]);

    expect(started(exitOf({ integration })).arguments).toMatchObject({
      amount: "1",
      useMaxAmount: true,
    });
  });

  it("includes every required option-backed exit scalar", () => {
    const integration = skyYield([
      {
        label: "Provider",
        name: "providerId",
        options: ["provider-a"],
        required: true,
        type: "string",
      },
      {
        label: "Resource",
        name: "tronResource",
        options: ["ENERGY"],
        required: true,
        type: "enum",
      },
      {
        label: "Validators",
        name: "validatorAddresses",
        required: true,
        type: "string",
      },
    ]);
    const balances = [
      balanceOf(
        { validators: [yieldApiValidatorFixture({ address: "validator-a" })] },
        integration
      ),
    ];

    expect(started(exitOf({ balances, integration })).arguments).toMatchObject({
      providerId: "provider-a",
      tronResource: "ENERGY",
      validatorAddresses: ["validator-a"],
    });
  });

  it("keeps Max bound to the latest live maximum", () => {
    const integration = skyYield([amountField()]);
    const exit = exitOf({
      balances: [balanceOf({ amount: "0.75" }, integration)],
      form: { amount: "1", useMax: true },
      integration,
    });

    expect(exit?.amountValue).toBe("0.75");
    expect(started(exit).arguments).toMatchObject({
      amount: "0.75",
      useMaxAmount: true,
    });
  });

  it("values a partial exit in USD from the entered amount", () => {
    const integration = skyYield([amountField({ maximum: "2", minimum: "0" })]);
    const exit = exitOf({
      balances: [balanceOf({ amount: "2", amountUsd: "10" }, integration)],
      form: { amount: "0.5" },
      integration,
    });

    expect(exit?.amount).toEqual(new BigNumber("0.5"));
    expect(exit?.amountUsd?.toString(10)).toBe("2.5");
  });

  it("offers an exit only while the active balances hold exactly one token", () => {
    const integration = skyYield([amountField()]);
    const active = (
      amount: string,
      token: (typeof EarnBalance.Encoded)["token"] = usdsToken
    ) =>
      balanceOf(
        { amount, amountUsd: amount, token, type: "active" },
        integration
      );

    const single = exitOf({
      balances: [active("1.25"), active("0.75")],
      integration,
    });
    expect(single?.balance.amount.toFixed()).toBe("2");
    expect(single?.token.symbol).toBe("USDS");
    expect(single?.maxAmount.toFixed()).toBe("2");
    expect(
      exitOf({
        balances: [
          active("1.25"),
          active("10", {
            ...usdsToken,
            address: "0x0000000000000000000000000000000000000007",
            symbol: "USDT",
          }),
        ],
        integration,
      })
    ).toBeNull();
  });

  it("withdraws a confidential position in its revealed vault shares, valued in the underlying", () => {
    const { cShare, cUsdc } = confidentialFixture;
    const integration = confidentialYieldFixture();
    const exit = exitOf({
      balances: [
        balanceOf(
          {
            amount: "0.151",
            amountRaw: "151000",
            amountUsd: "0.151",
            shareAmount: "0.146787",
            shareAmountRaw: "146787",
            shareToken: cShare,
            token: cUsdc,
            type: "active",
          },
          integration
        ),
      ],
      integration,
    });

    expect(exit?.token.symbol).toBe(cShare.symbol);
    expect(exit?.balance.amount.toFixed()).toBe("0.146787");
    expect(exit?.maxAmount.toFixed()).toBe("0.146787");
    expect(exit?.balance.value?.amount.toFixed()).toBe("0.151");
    expect(exit?.balance.value?.token.symbol).toBe(cUsdc.symbol);
  });

  it.each([
    { name: "a typed", form: { amount: "0.1" } },
    { name: "the Max", form: { useMax: true } },
  ])("never estimates the fee of $name confidential amount", ({ form }) => {
    const { cShare, cUsdc } = confidentialFixture;
    const integration = confidentialYieldFixture();
    const exit = exitOf({
      balances: [
        balanceOf(
          {
            amount: "0.151",
            amountRaw: "151000",
            shareAmount: "0.146787",
            shareAmountRaw: "146787",
            shareToken: cShare,
            token: cUsdc,
            type: "active",
          },
          integration
        ),
      ],
      form,
      integration,
    });

    // Review encrypts the amount; an estimate would send it as is.
    expect(exit?.submission._tag).toBe("Start");
    expect(exit?.simulation).toBeNull();
  });
});

describe("Exit of one of several staked tokens", () => {
  const wstethAddress = "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0";
  const stethAddress = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
  const eth = baseDto.token;
  const steth = { ...eth, address: stethAddress, symbol: "stETH" };
  const wsteth = { ...eth, address: wstethAddress, symbol: "wstETH" };
  /** Lido: both tokens are valued in ETH, and an exit names the one it takes. */
  const lidoWith = (inputToken: Partial<ExitField>) =>
    yieldApiYieldFixture({
      ...skySavingsRateFields,
      id: "ethereum-eth-lido-staking",
      inputTokens: [eth],
      mechanics: {
        ...baseDto.mechanics,
        arguments: {
          enter: { fields: [] },
          exit: {
            fields: [
              amountField(),
              {
                label: "Input Token",
                name: "inputToken",
                options: [
                  stethAddress.toLowerCase(),
                  wstethAddress.toLowerCase(),
                ],
                required: false,
                type: "string",
                ...inputToken,
              },
            ],
          },
        },
      },
      outputToken: steth,
      providerId: "lido",
      token: steth,
      tokens: [steth, wsteth],
    });
  const lido = lidoWith({});
  const held = (token: typeof steth, amount: string, value: string) =>
    balanceOf(
      {
        amount: value,
        amountUsd: String(Number(value) * 1000),
        shareAmount: amount,
        shareToken: token,
        token: eth,
        type: "active",
      },
      lido
    );
  const twoSteth = held(steth, "2", "2");
  const oneWsteth = held(wsteth, "1", "1.2");
  const wstethOption = Schema.decodeSync(TokenAddress)(
    wstethAddress.toLowerCase()
  );

  it("exits wstETH alone in wstETH, naming it", () => {
    const exit = exitOf({
      balances: [oneWsteth],
      form: { exitSource: wstethOption, useMax: true },
      integration: lido,
    });

    expect(exit).toMatchObject({
      amountValue: "1",
      sources: [{ token: { symbol: "wstETH" } }],
    });
    expect(exit?.amountUsd?.toFixed()).toBe("1200");
    expect(started(exit)).toMatchObject({
      arguments: {
        amount: "1",
        inputToken: wstethOption,
        useMaxAmount: true,
      },
      intake: { unstakeToken: { symbol: "wstETH" } },
    });
  });

  it("exits shares the API counts only in base units", () => {
    const rawOnly = balanceOf(
      {
        amount: "1.2",
        shareAmountRaw: "1000000000000000000",
        shareToken: wsteth,
        token: eth,
        type: "active",
      },
      lido
    );
    const exit = exitOf({
      balances: [rawOnly],
      form: { exitSource: wstethOption, useMax: true },
      integration: lido,
    });

    expect(exit).toMatchObject({ amountValue: "1", canFillMax: true });
    expect(started(exit).arguments).toMatchObject({ amount: "1" });
  });

  it.each<[string, Partial<ExitField>]>([
    ["names no options", { options: [], required: true }],
    [
      "names only tokens not held",
      { options: [usdsAddress.toLowerCase()], required: true },
    ],
  ])(
    "is unavailable while the token it requires %s, whatever is typed",
    (_case, inputToken) => {
      expect(
        exitOf({
          balances: [oneWsteth],
          form: { amount: "1" },
          integration: lidoWith(inputToken),
        })
      ).toMatchObject({ blocker: "Unavailable", disabled: true });
    }
  );

  it("exits one of two held tokens, never more than its own balance", () => {
    const balances = [twoSteth, oneWsteth];
    const untouched = exitOf({ balances, integration: lido });
    expect(untouched?.source?.token.symbol).toBe("stETH");
    expect(untouched?.maxAmount.toFixed()).toBe("2");
    expect(untouched?.sources.map(({ token }) => token.symbol)).toEqual([
      "stETH",
      "wstETH",
    ]);

    const wstethMax = exitOf({
      balances,
      form: { exitSource: wstethOption, useMax: true },
      integration: lido,
    });
    expect(started(wstethMax).arguments).toMatchObject({
      amount: "1",
      inputToken: wstethOption,
    });
    expect(
      exitOf({
        balances,
        form: { amount: "1.5", exitSource: wstethOption },
        integration: lido,
      })
    ).toMatchObject({ blocker: "InsufficientBalance" });
  });

  it("opens on the token worth most, not on dust another left behind", () => {
    const dust = held(steth, "0.000000000000000001", "0.000000000000000001");

    expect(
      exitOf({ balances: [dust, oneWsteth], integration: lido })?.source?.token
        .symbol
    ).toBe("wstETH");
  });

  it("never carries an amount over to another token", () => {
    // The wstETH typed for is gone: the form shows the stETH left, unfilled.
    expect(
      exitOf({
        balances: [twoSteth],
        form: { amount: "1", exitSource: wstethOption },
        integration: lido,
      })
    ).toMatchObject({
      amountValue: "0",
      blocker: "EnterAmount",
      token: { symbol: "stETH" },
    });
  });
});

describe("Exit receive token selection", () => {
  it("offers the private batched and instant public exits of a confidential vault", () => {
    const { cUsdc, depositBatcher, redeemBatcher, usdc } = confidentialFixture;
    const vault = confidentialYieldFixture({
      inputTokens: [cUsdc, usdc],
      mechanics: {
        ...baseDto.mechanics,
        arguments: {
          enter: {
            fields: [
              {
                isArray: true,
                label: "Encrypted Leg Amounts",
                name: "encryptedLegAmounts",
                options: [depositBatcher],
                type: "string",
              },
            ],
          },
          exit: {
            fields: [
              {
                isArray: true,
                label: "Encrypted Leg Amounts",
                name: "encryptedLegAmounts",
                options: [redeemBatcher],
                type: "string",
              },
              {
                label: "Output Token",
                name: "outputToken",
                options: [usdc.address, cUsdc.address],
                type: "string",
              },
            ],
          },
        },
      },
    });

    expect(
      resolvePositionDetailsExitReceiveTokenSelection({
        integration: vault,
        selectedAddress: null,
      })
    ).toMatchObject({
      confidentialExit: "batched",
      selected: { address: cUsdc.address, symbol: "cUSDC" },
    });
    expect(
      resolvePositionDetailsExitReceiveTokenSelection({
        integration: vault,
        selectedAddress: Schema.decodeSync(TokenAddress)(usdc.address),
      })
    ).toMatchObject({
      confidentialExit: "instant",
      selected: { address: usdc.address, symbol: "USDC" },
    });
  });

  it.each([
    { name: "advertises no exit outputToken field", fields: [] },
    {
      name: "advertises an empty optional outputToken list",
      fields: [outputTokenField([], false)],
    },
  ])("offers no choice when a yield $name", ({ fields }) => {
    expect(
      resolvePositionDetailsExitReceiveTokenSelection({
        integration: skyYield(fields),
        selectedAddress: null,
      })
    ).toBeNull();
  });
});

describe("Position exit submission", () => {
  it("blocks an exit whose required receive token is unresolved", () => {
    const integration = skyYield([outputTokenField(["0x"], true)]);

    expect(
      resolvePositionDetailsExitSubmission({
        amountValid: true,
        canMount: true,
        facts: {
          additionalAddresses: null,
          address,
          amount: new BigNumber("0.4"),
          inputToken: null,
          integration,
          receiveToken: null,
          stakedOrLiquidBalances: [],
          token: integration.token,
          useMaxAmount: false,
        },
        kycBlocking: false,
        token: integration.token,
      })
    ).toEqual({ _tag: "Unavailable" });
  });

  const confidentialExit = ({
    amount,
    balance,
    integration = confidentialYieldFixture(),
    useMaxAmount,
  }: {
    readonly amount: string;
    readonly balance: Partial<typeof EarnBalance.Encoded>;
    readonly integration?: EarnYieldWithProvider;
    readonly useMaxAmount: boolean;
  }) =>
    resolvePositionDetailsExitSubmission({
      amountValid: true,
      canMount: true,
      facts: {
        additionalAddresses: null,
        address,
        amount: new BigNumber(amount),
        inputToken: null,
        integration,
        receiveToken: null,
        stakedOrLiquidBalances: [
          Schema.decodeSync(EarnBalance)(
            yieldBalanceFixture({
              shareToken: { ...confidentialFixture.cShare, decimals: 8 },
              token: confidentialFixture.cUsdc,
              ...balance,
            })
          ),
        ],
        token: integration.token,
        useMaxAmount,
      },
      kycBlocking: false,
      token: integration.token,
    });

  it("redeems the typed share amount on a partial confidential exit", () => {
    const shareToken = { ...confidentialFixture.cShare, decimals: 8 };
    expect(
      confidentialExit({
        amount: "2.5",
        balance: {
          amount: "12.5",
          amountRaw: "12500000",
          shareAmount: "10",
          shareAmountRaw: "1000000000",
          shareToken,
        },
        integration: confidentialYieldFixture({
          state: {
            pricePerShareState: {
              price: 1.25,
              quoteToken: confidentialFixture.usdc,
              shareToken,
            },
          },
        }),
        useMaxAmount: false,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: { request: { arguments: { shareAmountRaw: "250000000" } } },
    });
  });

  it("redeems every revealed share on a max confidential exit", () => {
    expect(
      confidentialExit({
        amount: "12.345678",
        balance: {
          amount: "12.345678",
          amountRaw: "12345678",
          shareAmountRaw: "1234567891",
        },
        useMaxAmount: true,
      })
    ).toMatchObject({
      _tag: "Start",
      prepared: { request: { arguments: { shareAmountRaw: "1234567891" } } },
    });
  });

  it("offers no confidential exit while the share balance is still hidden", () => {
    expect(
      confidentialExit({
        amount: "1",
        balance: {
          amount: "0",
          amountRaw: "0",
          isEncrypted: true,
          shareAmountRaw: "0xhandle",
        },
        useMaxAmount: false,
      })
    ).toEqual({ _tag: "Unavailable" });
  });

  it("offers no partial confidential exit worth less than one share unit", () => {
    expect(
      confidentialExit({
        amount: "0.000000001",
        balance: {
          amount: "12.345678",
          amountRaw: "12345678",
          shareAmountRaw: "1234567891",
        },
        useMaxAmount: false,
      })
    ).toEqual({ _tag: "Invalid" });
  });
});
