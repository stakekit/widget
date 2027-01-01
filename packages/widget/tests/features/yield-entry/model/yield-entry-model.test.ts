import BigNumber from "bignumber.js";
import { DateTime, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import type {
  ActionCommand,
  ActionSimulation,
} from "../../../../src/domain/earn/action-models.ts";
import { WalletCampaignRewards } from "../../../../src/domain/earn/campaign-rewards.ts";
import { YieldCampaign } from "../../../../src/domain/earn/campaign.ts";
import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import {
  ProviderOption,
  TokenAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import type { Token } from "../../../../src/domain/token/token.ts";
import { projectYieldEntry } from "../../../../src/features/yield-entry/index.ts";
import type {
  ApiInputReadError,
  ApiReadError,
} from "../../../../src/queries/conventions.ts";
import {
  confidentialYieldFixture,
  yieldApiCampaignDtoFixture,
  yieldApiCampaignRewardsDtoFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { genericHost, rawHost } from "../../../support/host-wallet.ts";
import { unreachable } from "../../../support/queries.ts";
import {
  connectedWallet,
  unsupportedWallet,
  walletShare,
} from "../../../support/wallet.ts";
import { entryInput, nativeYield } from "./entry-fixture.ts";
const eth = nativeYield.token;
const usdc: Token = {
  ...eth,
  address: Schema.decodeSync(TokenAddress)(
    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
  ),
  decimals: 6,
  name: "USD Coin",
  symbol: "USDC",
};

const simulation = (
  gas: string | null,
  entryReserveEstimate?: string
): ActionSimulation => ({
  gas: { amount: gas === null ? null : new BigNumber(gas), token: eth },
  ...(entryReserveEstimate === undefined
    ? {}
    : { entryReserveEstimate: new BigNumber(entryReserveEstimate) }),
});

const ethPrices = new Prices(
  new Map([
    [
      `${eth.network}-`,
      { price: new BigNumber(2000), price24H: new BigNumber(2000) },
    ],
  ])
);

/** A yield whose enter amount takes these limits; `-1` both forces Max. */
const yieldWithEnterLimits = ({
  maximum,
  minimum,
}: {
  readonly maximum?: string;
  readonly minimum: string;
}) => {
  const base = yieldApiYieldDtoFixture();
  return yieldApiYieldFixture({
    mechanics: {
      ...base.mechanics,
      arguments: {
        ...base.mechanics.arguments,
        enter: {
          fields: [
            {
              label: "Amount",
              ...(maximum === undefined ? {} : { maximum }),
              minimum,
              name: "amount",
              required: true,
              type: "string",
            },
          ],
        },
      },
    },
  });
};

describe("a yield that takes the whole balance", () => {
  const formFor = (availableAmount: BigNumber | null) =>
    projectYieldEntry({
      ...entryInput({
        amount: "",
        availableAmount,
        yieldDto: yieldWithEnterLimits({ maximum: "-1", minimum: "-1" }),
      }),
      queries: { entryPrices: AsyncResult.success(ethPrices) },
    }).form;

  it("stands for the balance and its value", () => {
    const form = formFor(new BigNumber(2));
    expect(form.amountValue).toBe("2");
    expect(form.priceUsd?.toFixed()).toBe("4000");
    expect(form.amountEntered).toBe(true);
  });

  it("states no amount or value while the balance is unknown", () => {
    const form = formFor(null);
    expect(form.amountValue).toBe("");
    expect(form.priceUsd).toBeNull();
    expect(form.amountEntered).toBe(false);
  });
});

describe("network fee estimate", () => {
  const feeFor = (
    result: AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>,
    { connected = true, hidden = false, priced = true } = {}
  ) =>
    projectYieldEntry({
      ...entryInput({ amount: "1", connected }),
      configuration: { hideGasFee: hidden },
      queries: {
        feeSimulation: result,
        ...(priced ? { entryPrices: AsyncResult.success(ethPrices) } : {}),
      },
    }).form.networkFee;
  const estimate = AsyncResult.success(simulation("0.0003"));

  it("states the fee in the gas token with its fiat value", () => {
    const note = feeFor(estimate);
    expect(note?._tag).toBe("Estimate");
    const fee = note?._tag === "Estimate" ? note.fee : null;
    expect(fee?.amount.toFixed()).toBe("0.0003");
    expect(fee?.token.symbol).toBe("ETH");
    expect(fee?.usd?.toFixed()).toBe("0.6");
  });

  it("states the fee alone without a price", () => {
    const note = feeFor(estimate, { priced: false });
    const fee = note?._tag === "Estimate" ? note.fee : null;
    expect(fee?.amount.toFixed()).toBe("0.0003");
    expect(fee?.usd).toBeNull();
  });

  it("holds no line when the host hides gas fees or no wallet is connected", () => {
    expect(feeFor(estimate, { hidden: true })).toBeNull();
    expect(feeFor(AsyncResult.initial(true), { connected: false })).toBeNull();
  });

  it("shows a pending fee only for a new estimate in flight", () => {
    expect(feeFor(AsyncResult.initial(true))).toEqual({ _tag: "Pending" });
    expect(feeFor(AsyncResult.initial(false))).toEqual({ _tag: "Unknown" });
    expect(feeFor(AsyncResult.fail(unreachable("action-simulation")))).toEqual({
      _tag: "Unknown",
    });
  });

  it("holds the line unknown without an amount or for unpriced gas", () => {
    expect(projectYieldEntry(entryInput()).form.networkFee).toEqual({
      _tag: "Unknown",
    });
    for (const gas of [null, "0"]) {
      expect(feeFor(AsyncResult.success(simulation(gas)))).toEqual({
        _tag: "Unknown",
      });
    }
  });
});

describe("Max gas reserve", () => {
  const reserve = (
    result: AsyncResult.AsyncResult<ActionSimulation, ApiInputReadError>,
    {
      hidden = false,
      token = eth,
      availableAmount = new BigNumber(2),
      yieldDto = nativeYield,
    }: {
      hidden?: boolean;
      token?: Token;
      availableAmount?: BigNumber | null;
      yieldDto?: typeof nativeYield;
    } = {}
  ) =>
    projectYieldEntry({
      ...entryInput({ amount: "2", availableAmount, token, yieldDto }),
      configuration: { hideGasFee: hidden },
      queries: { reserveSimulation: result },
    }).form;
  const gas = AsyncResult.success(simulation("0.0003"));
  const unstated = { _tag: "Unstated", token: eth };

  it("keeps nothing aside of a token that does not pay the gas", () => {
    const view = reserve(AsyncResult.initial(false), { token: usdc });
    expect(view.fillMax).toEqual({ amount: "2", useMax: true });
    expect(view.maxGasReserveNote).toBeNull();
  });

  it("fills the balance less the gas and states the reserve even before Max is pressed", () => {
    const view = reserve(gas);
    expect(view.fillMax).toEqual({ amount: "1.9997", useMax: true });
    expect(view.maxGasReserveNote).toEqual({
      _tag: "Reserve",
      amount: new BigNumber("0.0003"),
      token: eth,
    });
  });

  it("keeps the entry reserve in place of the gas where the API gives one", () => {
    const view = reserve(AsyncResult.success(simulation("0.000005", "0.007")));
    expect(view.fillMax).toEqual({ amount: "1.993", useMax: true });
    expect(view.maxGasReserveNote).toMatchObject({
      _tag: "Reserve",
      amount: new BigNumber("0.007"),
    });
  });

  it("validates a typed amount against the balance alone", () => {
    expect(reserve(gas).validation.hasErrors).toBe(false);
  });

  it("withholds Max while the gas token reserve is loading or unknown", () => {
    const loading = reserve(AsyncResult.initial(true));
    expect(loading.maxAmount).toBeNull();
    expect(loading.maxGasReserveNote).toEqual({ _tag: "Pending", token: eth });
    for (const result of [
      AsyncResult.initial<ActionSimulation>(false),
      AsyncResult.success(simulation(null)),
    ]) {
      const view = reserve(result);
      expect(view.maxAmount).toBeNull();
      expect(view.maxGasReserveNote).toEqual(unstated);
    }
  });

  it("leaves the reserve's amount unsaid when the host hides gas fees", () => {
    expect(
      reserve(AsyncResult.initial(true), { hidden: true }).maxGasReserveNote
    ).toEqual(unstated);
    const hidden = reserve(gas, { hidden: true });
    expect(hidden.maxGasReserveNote).toEqual(unstated);
    expect(hidden.fillMax).toEqual({ amount: "1.9997", useMax: true });
  });

  it("keeps the line unsaid at zero or when the yield's maximum held Max", () => {
    expect(
      reserve(AsyncResult.success(simulation("0"))).maxGasReserveNote
    ).toEqual(unstated);
    expect(
      reserve(gas, {
        yieldDto: yieldWithEnterLimits({ minimum: "0", maximum: "1" }),
      }).maxGasReserveNote
    ).toEqual(unstated);
  });

  it("says nothing without a balance", () => {
    expect(
      reserve(gas, { availableAmount: null }).maxGasReserveNote
    ).toBeNull();
  });
});

describe("Yield Entry simulations", () => {
  const amountOf = (command: ActionCommand | null) =>
    command?.arguments?.amount;

  it("simulates the typed amount, and the whole gas token balance for Max", () => {
    const { simulations } = projectYieldEntry(entryInput({ amount: "1.5" }));

    expect(amountOf(simulations.fee)).toBe("1.5");
    expect(amountOf(simulations.reserve)).toBe("2");
    expect(simulations.reserve?.arguments?.useMaxAmount).toBeUndefined();
  });

  it("simulates only the reserve before an amount is typed or past the balance", () => {
    expect(projectYieldEntry(entryInput()).simulations.fee).toBeNull();
    const { simulations } = projectYieldEntry(entryInput({ amount: "3" }));
    expect(simulations.fee).toBeNull();
    expect(amountOf(simulations.reserve)).toBe("2");
  });

  it("has no reserve to simulate for a token that does not pay the gas", () => {
    const { simulations } = projectYieldEntry(
      entryInput({
        amount: "10",
        availableAmount: new BigNumber(50),
        token: usdc,
      })
    );

    expect(amountOf(simulations.fee)).toBe("10");
    expect(simulations.reserve).toBeNull();
  });

  it("simulates nothing without a connected wallet", () => {
    expect(
      projectYieldEntry(entryInput({ amount: "1", connected: false }))
        .simulations
    ).toEqual({ fee: null, reserve: null });
  });

  it("simulates nothing for a confidential vault, which takes the amount encrypted", () => {
    const vault = confidentialYieldFixture();
    expect(
      projectYieldEntry({
        ...entryInput({
          amount: "1",
          availableAmount: null,
          token: vault.inputTokens[0]!,
          yieldDto: vault,
        }),
        wallet: walletShare({
          ...connectedWallet(),
          network: "ethereum-sepolia",
        }),
      }).simulations
    ).toEqual({ fee: null, reserve: null });
  });

  it("simulates nothing the yield's limits refuse, and Max's reserve within them", () => {
    const limited = yieldWithEnterLimits({ maximum: "1.5", minimum: "1" });
    const simulate = (amount: string, availableAmount = new BigNumber(2)) =>
      projectYieldEntry(
        entryInput({ amount, availableAmount, yieldDto: limited })
      ).simulations;

    expect(simulate("0.5").fee).toBeNull();
    expect(simulate("1.6").fee).toBeNull();
    expect(amountOf(simulate("1.2").fee)).toBe("1.2");
    // Max draws on the yield's maximum, not the whole balance.
    expect(
      projectYieldEntry(entryInput({ amount: "1.2", yieldDto: limited })).form
        .stakeMaxAmount
    ).toEqual(new BigNumber("1.5"));
    expect(amountOf(simulate("1.2").reserve)).toBe("1.5");
    // A balance under the minimum leaves Max nothing to draw on.
    expect(simulate("0", new BigNumber("0.5")).reserve).toBeNull();
  });
});

describe("A yield the host's list leaves out", () => {
  it("can't be entered, though the yield last read is open", () => {
    const cta = (enterable: ReadonlyArray<typeof nativeYield.id>) =>
      projectYieldEntry({
        ...entryInput({ amount: "1" }),
        configuration: {
          hideGasFee: false,
          externalProviders: {
            ...rawHost(),
            enterableYieldIds: new Set(enterable),
          },
        },
      }).form.cta;

    expect(cta([])).toMatchObject({ disabled: true, blocker: "YieldClosed" });
    expect(cta([nativeYield.id])).toMatchObject({ disabled: false });
  });
});

describe("Enter input token", () => {
  const native: Token = {
    decimals: 18,
    name: "Ethereum",
    network: "ethereum",
    symbol: "ETH",
  };

  it("sends the native token placeholder when the selected token has no address", () => {
    expect(
      projectYieldEntry(entryInput({ amount: "1", token: native })).form
        .submission
    ).toMatchObject({
      intake: { request: { arguments: { inputToken: "0x" } } },
    });
  });

  it("sends the token address when the selected token has one", () => {
    const eEth: Token = {
      address: Schema.decodeSync(TokenAddress)(
        "0x35fA164735182de50811E8e2E824cFb9B6118ac2"
      ),
      decimals: 18,
      name: "ether.fi ETH",
      network: "ethereum",
      symbol: "eETH",
    };

    expect(
      projectYieldEntry(entryInput({ amount: "1", token: eEth })).form
        .submission
    ).toMatchObject({
      intake: {
        request: {
          arguments: {
            inputToken: "0x35fA164735182de50811E8e2E824cFb9B6118ac2",
          },
        },
      },
    });
  });

  it("flags a positive amount when the scanned balance is zero", () => {
    expect(
      projectYieldEntry(
        entryInput({
          amount: "1",
          availableAmount: new BigNumber(0),
          token: native,
        })
      ).form.validation.errors.stakeAmountGreaterThanAvailableAmount
    ).toBe(true);
  });
});

describe("Yield entry balance warning", () => {
  /** The Earn form before the user typed anything: no amount, not validated. */
  const projectUntyped = ({
    availableAmount,
    minimum = "1",
  }: {
    readonly availableAmount: BigNumber;
    readonly minimum?: string;
  }) => {
    const yieldDto = yieldWithEnterLimits({ minimum });
    return projectYieldEntry(entryInput({ availableAmount, yieldDto })).form;
  };

  it("flags a balance below the minimum before any amount is typed", () => {
    expect(
      projectUntyped({ availableAmount: new BigNumber("0.7689") })
        .balanceWarning
    ).toEqual({ _tag: "BelowMinimum", minimum: new BigNumber("1") });
  });

  it("flags an empty balance before any amount is typed", () => {
    expect(
      projectUntyped({ availableAmount: new BigNumber(0), minimum: "0" })
        .balanceWarning
    ).toEqual({ _tag: "NoBalance" });
  });

  it("disables the call to action as short of the token while the balance cannot fund an entry", () => {
    expect(
      projectUntyped({ availableAmount: new BigNumber("0.7689") }).cta
    ).toMatchObject({
      _tag: "Submit",
      blocker: "InsufficientBalance",
      disabled: true,
    });
  });
});

describe("Min", () => {
  const project = ({
    amount = "0",
    availableAmount = new BigNumber(100),
    maximum,
    minimum,
  }: {
    readonly amount?: string;
    readonly availableAmount?: BigNumber | null;
    readonly maximum?: string;
    readonly minimum: string;
  }) =>
    projectYieldEntry(
      entryInput({
        amount,
        availableAmount,
        token: usdc,
        yieldDto: yieldWithEnterLimits({
          ...(maximum === undefined ? {} : { maximum }),
          minimum,
        }),
      })
    ).form;

  it("fills the yield's minimum, rounded up to what the token can hold", () => {
    expect(project({ minimum: "0.0000002" }).minAmount?.toFixed()).toBe(
      "0.000001"
    );
    expect(project({ minimum: "1.5" }).minAmount?.toFixed()).toBe("1.5");
  });

  it("fills an amount the minimum accepts, where one below it is refused", () => {
    const minAmount = project({ minimum: "0.0000002" }).minAmount;
    const filled = project({
      amount: minAmount?.toFixed() ?? "",
      minimum: "0.0000002",
    });
    const below = project({ amount: "0.0000001", minimum: "0.0000002" });

    expect(filled.validation.errors.stakeAmountLessThanMin).toBe(false);
    expect(below.validation.errors.stakeAmountLessThanMin).toBe(true);
  });

  it("has nothing to fill without a minimum, or when the yield takes the whole balance", () => {
    expect(project({ minimum: "0" }).minAmount).toBeNull();
    expect(project({ maximum: "-1", minimum: "-1" }).minAmount).toBeNull();
    expect(project({ minimum: "0" }).fillMin).toBeNull();
  });

  it("fills only a minimum the balance can fund, or one it cannot know", () => {
    expect(project({ minimum: "100000" }).fillMin).toBeNull();
    expect(
      project({ availableAmount: new BigNumber(0), minimum: "1" }).fillMin
    ).toBeNull();
    expect(project({ minimum: "1" }).fillMin).toEqual({
      amount: "1",
      useMax: false,
    });
    expect(
      project({ availableAmount: null, minimum: "100000" }).fillMin
    ).toEqual({ amount: "100000", useMax: false });
  });

  it("warns of the minimum it fills, not one finer than the token holds", () => {
    expect(
      project({
        availableAmount: new BigNumber("0.0000001"),
        minimum: "0.0000002",
      }).balanceWarning
    ).toEqual({ _tag: "BelowMinimum", minimum: new BigNumber("0.000001") });
  });

  it("stands for the minimum Min fills before an amount is typed, where the entry defaults to it", () => {
    const projected = projectYieldEntry(
      entryInput({
        amount: null,
        availableAmount: new BigNumber(100),
        token: usdc,
        yieldDto: yieldWithEnterLimits({ minimum: "0.0000002" }),
      })
    ).form;

    expect(projected.amount.toFixed()).toBe("0.000001");
    expect(projected.validation.errors.stakeAmountLessThanMin).toBe(false);
  });
});

describe("Campaign Minimum notice", () => {
  // The fixture campaign runs on ETH staking, with a Campaign Minimum of 10.
  const runningCampaign = {
    campaign: Schema.decodeUnknownSync(YieldCampaign)(
      yieldApiCampaignDtoFixture()
    ),
    now: DateTime.makeUnsafe("2026-12-14T00:00:00.000Z"),
  };
  const counted = (held: number) =>
    AsyncResult.success({
      items: [
        Schema.decodeUnknownSync(WalletCampaignRewards)(
          yieldApiCampaignRewardsDtoFixture({
            qualification: {
              status: "below_threshold",
              qualifyingBalance: String(held),
              incentivizedBalance: "0",
            },
          })
        ),
      ],
    });
  const notice = ({
    amount,
    campaign = runningCampaign,
    rewards = counted(0),
    token = eth,
  }: {
    readonly amount: string;
    readonly campaign?: typeof runningCampaign;
    readonly rewards?: AsyncResult.AsyncResult<
      { items: ReadonlyArray<WalletCampaignRewards> },
      ApiReadError
    >;
    readonly token?: Token;
  }) =>
    projectYieldEntry({
      ...entryInput({ amount, availableAmount: new BigNumber(100), token }),
      campaign,
      queries: { campaignRewards: rewards },
    }).form.campaignNotice;

  it("says how much more an amount short of the Campaign Minimum needs", () => {
    expect(notice({ amount: "4" })).toEqual({
      _tag: "BelowCampaignMinimum",
      minimum: new BigNumber(10),
      shortfall: new BigNumber(6),
      token: eth,
    });
  });

  it("counts what the wallet already holds toward the Campaign Minimum", () => {
    expect(notice({ amount: "4", rewards: counted(3.5) })).toMatchObject({
      shortfall: new BigNumber(2.5),
    });
    expect(notice({ amount: "4", rewards: counted(6) })).toBeNull();
  });

  it("says nothing before an amount is typed, or once it is enough", () => {
    expect(notice({ amount: "0" })).toBeNull();
    expect(notice({ amount: "10" })).toBeNull();
  });

  it("says nothing while what the wallet counts is unknown", () => {
    expect(
      notice({ amount: "4", rewards: AsyncResult.initial(true) })
    ).toBeNull();
    expect(
      notice({
        amount: "4",
        rewards: AsyncResult.fail(unreachable("campaign-rewards")),
      })
    ).toBeNull();
  });

  it("says a wallet the campaign excludes can't earn it, whatever the amount", () => {
    const excluded = AsyncResult.success({
      items: [
        Schema.decodeUnknownSync(WalletCampaignRewards)(
          yieldApiCampaignRewardsDtoFixture({
            qualification: {
              status: "not_eligible",
              qualifyingBalance: "0",
              incentivizedBalance: "0",
            },
          })
        ),
      ],
    });
    expect(notice({ amount: "4", rewards: excluded })).toEqual({
      _tag: "NotEligible",
    });
    expect(notice({ amount: "0", rewards: excluded })).toEqual({
      _tag: "NotEligible",
    });
  });

  it("says nothing while the campaign isn't earning", () => {
    const upcoming = {
      ...runningCampaign,
      now: DateTime.makeUnsafe("2026-11-01T00:00:00.000Z"),
    };
    const paused = {
      ...runningCampaign,
      campaign: { ...runningCampaign.campaign, status: "paused" as const },
    };
    expect(notice({ amount: "4", campaign: upcoming })).toBeNull();
    expect(notice({ amount: "4", campaign: paused })).toBeNull();
  });

  it("says nothing for a token other than the one the Campaign Minimum counts", () => {
    expect(notice({ amount: "4", token: usdc })).toBeNull();
  });
});

describe("Yield Entry call to action", () => {
  /** One ETH entered against a balance of ten. */
  const valid = entryInput({ amount: "1", availableAmount: new BigNumber(10) });
  const disconnected = entryInput({ amount: "1", connected: false });
  const empty = entryInput({ availableAmount: new BigNumber(10) });
  const submit = (blocker: string | null, disabled = true, loading = false) =>
    ({ _tag: "Submit", blocker, disabled, loading }) as const;

  it.each([
    {
      name: "connected with no yields",
      input: { ...valid, readiness: "Empty" },
      expected: { _tag: "Hidden" },
    },
    {
      name: "disconnected with no yields",
      input: { ...disconnected, readiness: "Empty" },
      expected: { _tag: "ConnectWallet", disabled: false, loading: false },
    },
    {
      name: "external provider owns connection",
      input: {
        ...disconnected,
        configuration: { hideGasFee: false, externalProviders: genericHost() },
      },
      expected: { _tag: "Hidden" },
    },
    {
      name: "raw host can be asked to connect",
      input: {
        ...disconnected,
        configuration: {
          hideGasFee: false,
          externalProviders: rawHost({ connect: async () => {} }),
        },
      },
      expected: { _tag: "ConnectWallet", disabled: false, loading: false },
    },
    {
      name: "raw host cannot be asked to connect",
      input: {
        ...disconnected,
        configuration: { hideGasFee: false, externalProviders: rawHost() },
      },
      expected: { _tag: "Hidden" },
    },
    {
      name: "host's wallet is on an unsupported network",
      input: {
        ...disconnected,
        configuration: { hideGasFee: false, externalProviders: genericHost() },
        wallet: walletShare(unsupportedWallet()),
      },
      expected: { _tag: "ConnectWallet", disabled: false, loading: false },
    },
    {
      name: "wallet is connecting",
      input: {
        ...disconnected,
        wallet: walletShare({ ...connectedWallet(), status: "connecting" }),
      },
      expected: { _tag: "ConnectWallet", disabled: true, loading: true },
    },
    {
      name: "Ledger account is a placeholder",
      input: {
        ...valid,
        wallet: walletShare({
          ...connectedWallet(),
          isLedgerLiveAccountPlaceholder: true,
        }),
      },
      expected: { _tag: "AddLedgerAccount", disabled: false, loading: false },
    },
    {
      name: "entry is blocked",
      input: { ...valid, readiness: "Ineligible" },
      expected: submit(null),
    },
    {
      name: "KYC blocks submission",
      input: { ...valid, kyc: { loading: false, blocking: true } },
      expected: submit("VerifyIdentity"),
    },
    {
      name: "balance falls short of the entry",
      input: entryInput({ amount: "20", availableAmount: new BigNumber(10) }),
      expected: submit("InsufficientBalance"),
    },
    {
      name: "blocked entry names its blocker",
      input: { ...empty, readiness: "Ineligible" },
      expected: submit("EnterAmount"),
    },
    {
      name: "refreshing entry does not name a blocker yet",
      input: { ...empty, readiness: "Refreshing" },
      expected: submit(null, true, true),
    },
    {
      name: "connected entry is valid",
      input: valid,
      expected: submit(null, false),
    },
  ] as const)("resolves the $name branch", ({ expected, input }) => {
    expect(projectYieldEntry(input).form.cta).toEqual(expected);
  });

  describe("an Earn entry's blocker", () => {
    const limitedYield = yieldWithEnterLimits({ minimum: "2", maximum: "5" });
    /** The CTA of `amount` entered, as Earn's selection reports it blocked. */
    const ctaOf = (
      amount: string,
      {
        availableAmount = new BigNumber(10),
        yieldDto = limitedYield,
      }: {
        readonly availableAmount?: BigNumber | null;
        readonly yieldDto?: typeof limitedYield;
      } = {}
    ) =>
      projectYieldEntry({
        ...entryInput({ amount, availableAmount, yieldDto }),
        readiness: "Ineligible",
      }).form.cta;

    it.each([
      { amount: "0", blocker: "EnterAmount", name: "no amount yet" },
      {
        amount: "20",
        blocker: "InsufficientBalance",
        name: "an amount above the balance",
      },
      {
        amount: "1",
        blocker: "BelowMinimum",
        name: "an amount below the minimum",
      },
      {
        amount: "8",
        blocker: "AboveMaximum",
        name: "an amount above the maximum",
      },
    ])("names $name", ({ amount, blocker }) => {
      expect(ctaOf(amount)).toEqual(submit(blocker));
    });

    it("names the minimum of a hidden confidential balance", () => {
      const base = confidentialYieldFixture();
      const vault = {
        ...base,
        mechanics: {
          ...base.mechanics,
          arguments: {
            ...base.mechanics.arguments,
            enter: {
              fields: {
                ...base.mechanics.arguments?.enter?.fields,
                ...limitedYield.mechanics.arguments?.enter?.fields,
              },
            },
          },
        },
      };
      const { cta } = projectYieldEntry({
        ...entryInput({
          amount: "1",
          availableAmount: null,
          token: vault.inputTokens[0]!,
          yieldDto: vault,
        }),
        wallet: walletShare({
          ...connectedWallet(),
          network: "ethereum-sepolia",
        }),
      }).form;
      expect(cta).toEqual(submit("BelowMinimum"));
    });

    it("names a balance that can't be read, whatever the amount", () => {
      for (const amount of ["0", "1", "3", "8"]) {
        expect(ctaOf(amount, { availableAmount: null })).toEqual(
          submit("BalanceUnavailable")
        );
      }
    });

    it("names a yield closed to deposits, whatever the amount or the balance", () => {
      const closed = { ...limitedYield, status: { enter: false, exit: true } };
      expect(ctaOf("3", { availableAmount: null, yieldDto: closed })).toEqual(
        submit("YieldClosed")
      );
      for (const amount of ["0", "3", "8"]) {
        expect(ctaOf(amount, { yieldDto: closed })).toEqual(
          submit("YieldClosed")
        );
      }
      const entry = projectYieldEntry(
        entryInput({
          amount: "3",
          availableAmount: new BigNumber(10),
          yieldDto: closed,
        })
      );
      expect(entry.form.submission).toEqual({ _tag: "Unavailable" });
      expect(entry.simulations).toEqual({ fee: null, reserve: null });
    });

    it("names a validator the yield requires and the entry lacks", () => {
      const base = yieldApiYieldDtoFixture();
      const validatorYield = yieldApiYieldFixture({
        mechanics: {
          ...base.mechanics,
          arguments: {
            ...base.mechanics.arguments,
            enter: {
              fields: [
                { label: "Amount", name: "amount", type: "string" },
                {
                  label: "Validator",
                  name: "validatorAddress",
                  required: true,
                  type: "string",
                },
              ],
            },
          },
        },
      });
      expect(ctaOf("3", { yieldDto: validatorYield })).toEqual(
        submit("SelectValidator")
      );
    });
  });
});

describe("Yield Entry projection", () => {
  it("prepares the entered amount and estimates its rewards at its providers' average rate", () => {
    const entry = projectYieldEntry({
      ...entryInput({ amount: "1", availableAmount: new BigNumber(10) }),
      validators: [0.04, 0.06].map((total, index) =>
        Schema.decodeSync(EarnValidator)(
          yieldApiValidatorFixture({
            address: `validator-${index}`,
            rewardRate: { rateType: "APR", total },
          })
        )
      ),
    }).form;

    expect(entry.submission).toMatchObject({
      intake: { request: { arguments: { amount: "1" } } },
    });
    expect(entry.validation.hasErrors).toBe(false);
    expect(entry.estimatedRewards?.rewardRateAverage.toFixed()).toBe("0.05");
  });

  it.each([
    { expected: "0", amount: "", policy: "PreserveIntent" },
    { expected: "2", amount: null, policy: "DefaultToMinimum" },
  ] as const)(
    "$policy decides whether no amount stands for the minimum",
    ({ expected, amount }) => {
      const entry = projectYieldEntry(
        entryInput({
          amount,
          yieldDto: yieldWithEnterLimits({ minimum: "2" }),
        })
      ).form;
      expect(entry.amount.toFixed()).toBe(expected);
      if (amount === null) {
        expect(entry.submission).toMatchObject({
          intake: { request: { arguments: { amount: "2" } } },
        });
      } else {
        expect(entry.submission._tag).toBe("Invalid");
      }
    }
  );

  it("validates the amount only once one is entered, and marks a submitted entry", () => {
    const limited = yieldWithEnterLimits({ minimum: "2" });
    expect(
      projectYieldEntry({
        ...entryInput({ yieldDto: limited }),
        submitted: true,
      }).form.validation
    ).toMatchObject({ hasErrors: false, submitted: false });

    const typed = projectYieldEntry({
      ...entryInput({ amount: "1", yieldDto: limited }),
      submitted: true,
    }).form.validation;
    expect(typed.errors.stakeAmountLessThanMin).toBe(true);
    expect(typed.submitted).toBe(true);
  });

  it("submits the chosen provider option exactly as the yield advertises it", () => {
    const base = yieldApiYieldDtoFixture();
    const providerYield = yieldApiYieldFixture({
      mechanics: {
        ...base.mechanics,
        arguments: {
          ...base.mechanics.arguments,
          enter: {
            fields: [
              {
                label: "Provider",
                name: "providerId",
                options: ["P2P"],
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const input = entryInput({ amount: "1", yieldDto: providerYield });

    const entry = projectYieldEntry({
      ...input,
      selectedProviderOption: ProviderOption.make("P2P"),
    }).form;

    expect(entry.submission).toMatchObject({
      intake: {
        selectedProviderOption: "P2P",
        request: { arguments: { providerId: "P2P" } },
      },
    });
  });
});
