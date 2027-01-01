import BigNumber from "bignumber.js";
import { DateTime, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnPosition } from "../../../../src/domain/earn/balance.ts";
import { YieldCampaign } from "../../../../src/domain/earn/campaign.ts";
import { TokenBalance } from "../../../../src/domain/finance/models.ts";
import { earnEntry } from "../../../../src/features/earn/model/earn-page.ts";
import type { CatalogToken } from "../../../../src/features/earn/model/earn-selection/resolution.ts";
import { setAmount } from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import {
  emptyPositionEnterForm,
  positionEnter,
} from "../../../../src/features/position-details/model/position-enter.ts";
import type { YieldEntryContext } from "../../../../src/features/yield-entry/index.ts";
import {
  yieldApiCampaignDtoFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../../fixtures/index.ts";
import { catalogOf, earnReads } from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

const integration = yieldApiYieldFixture({
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    arguments: {
      ...yieldApiYieldDtoFixture().mechanics.arguments,
      enter: {
        fields: [
          {
            name: "amount",
            label: "Amount",
            type: "string",
            required: true,
            minimum: "1",
            maximum: "5",
          },
        ],
      },
    },
  },
});
const { token } = integration;
const balance = { amount: "4", token, availableYields: [integration.id] };
const positions = [
  Schema.decodeSync(EarnPosition)({
    yieldId: integration.id,
    balances: [
      yieldBalanceFixture({ amount: "1", token }),
      yieldBalanceFixture({
        amount: "2.5",
        token,
        validator: yieldApiValidatorFixture({ address: "another-validator" }),
      }),
      yieldBalanceFixture({ amount: "7", token, type: "claimable" }),
    ],
  }),
];
const estimate = AsyncResult.success({
  gas: { amount: new BigNumber("0.01"), token },
  entryReserveEstimate: new BigNumber("0.03"),
});
const campaign = {
  campaign: Schema.decodeUnknownSync(YieldCampaign)(
    yieldApiCampaignDtoFixture()
  ),
  now: DateTime.makeUnsafe("2026-12-14T00:00:00.000Z"),
};

const entries = (
  amount: string | null,
  queries: YieldEntryContext["queries"] = {},
  held: Readonly<{
    /** The tokens Earn lists; by default the yield's own. */
    catalog?: ReadonlyArray<CatalogToken>;
    integration?: typeof integration;
    positions?: ReadonlyArray<EarnPosition>;
    unchecked?: Parameters<typeof walletPositions>[1];
  }> = {}
) => {
  const { integration: yieldDto = integration, unchecked } = held;
  const read = held.positions ?? positions;
  const wallet = connectedWallet();
  const earn = earnReads({ wallet });
  const api = {
    catalog: held.catalog ?? catalogOf([yieldDto]),
    yields: [yieldDto],
    balances: [balance],
    positions: read,
    unchecked,
  };
  earn.resolve(api);
  if (amount !== null) {
    earn.change((entry, shown) => setAmount(entry, shown, amount));
  }
  const { view } = earn.resolve(api);
  const context: YieldEntryContext = {
    wallet: walletShare(wallet),
    configuration: { hideGasFee: false },
    kyc: { blocking: false, loading: false },
    campaign,
    queries: {
      positions: AsyncResult.success(walletPositions(read, unchecked)),
      ...queries,
    },
  };
  return [
    earnEntry({ ...context, view, submittedValidationKey: null }),
    positionEnter({
      ...context,
      integration: yieldDto,
      form: { ...emptyPositionEnterForm, amount },
      balances: [positions[0]!.balances[0]!],
      tokenBalances: AsyncResult.success([
        Schema.decodeUnknownSync(TokenBalance)(balance),
      ]),
    })!.entry,
  ] as const;
};

describe("Yield Entry across Earn and an existing position", () => {
  it("defaults only the top-up to Min and never replaces an explicitly cleared amount", () => {
    const [earn, topUp] = entries(null);
    expect(earn.form.amountValue).toBe("");
    expect(earn.simulations.fee).toBeNull();
    expect(topUp.form.amountValue).toBe("1");
    expect(topUp.simulations.fee?.arguments?.amount).toBe("1");
    for (const entry of entries("")) {
      expect(entry.form.amountValue).toBe("");
      expect(entry.form.submission._tag).toBe("Invalid");
    }
  });

  it("shows the balance-capped limit before deducting the Max gas reserve", () => {
    for (const entry of entries("2", { reserveSimulation: estimate })) {
      expect(entry.form.stakeMaxAmount).toEqual(new BigNumber("4"));
      expect(entry.form.fillMax).toEqual({ amount: "3.97", useMax: true });
    }
  });

  it("enters a yield whose own token is its output with the token it takes", () => {
    const steth = {
      ...token,
      address: "0xae7ab96520de3a18e5e111b5eaab095312d7fe84",
      name: "Lido Staked ETH",
      symbol: "stETH",
    };
    const lido = yieldApiYieldFixture({
      id: "ethereum-eth-lido-staking",
      inputTokens: [token],
      // Its gas is paid in ETH, not in its own token.
      mechanics: yieldApiYieldDtoFixture().mechanics,
      outputToken: steth,
      token: steth,
      tokens: [steth],
    });
    for (const entry of entries(
      "2",
      { reserveSimulation: estimate },
      {
        catalog: [{ token, availableYields: [lido.id] }],
        integration: lido,
      }
    )) {
      expect(entry.prices?.tokenList[0]?.symbol).toBe("ETH");
      expect(entry.form.availableAmount).toEqual(new BigNumber("4"));
      expect(entry.form.fillMax).toEqual({ amount: "3.97", useMax: true });
      expect(entry.form.submission).toMatchObject({
        _tag: "StartYieldFlow",
        intake: {
          selectedToken: { symbol: "ETH" },
          request: {
            yieldId: "ethereum-eth-lido-staking",
            arguments: { amount: "2", inputToken: "0x" },
          },
        },
      });
    }
  });

  it("drops the previous fee for an unusable amount, but keeps Max's balance-based reserve", () => {
    for (const amount of ["0.5", "4.1", "6"]) {
      for (const entry of entries(amount, {
        feeSimulation: estimate,
        reserveSimulation: estimate,
      })) {
        expect(entry.simulations.fee).toBeNull();
        expect(entry.form.networkFee).toEqual({ _tag: "Unknown" });
        expect(entry.simulations.reserve?.arguments?.amount).toBe("4");
        expect(entry.form.fillMax).toEqual({ amount: "3.97", useMax: true });
        expect(entry.form.submission._tag).toBe("Invalid");
      }
    }
  });

  const retainedFee = {
    _tag: "Estimate",
    fee: { amount: new BigNumber("0.01") },
  };

  it("retains an estimate while refreshing, but does not let its gas stand in for the pending Max reserve", () => {
    for (const entry of entries("2", {
      feeSimulation: AsyncResult.waiting(estimate),
      reserveSimulation: AsyncResult.initial(true),
    })) {
      expect(entry.form.networkFee).toMatchObject(retainedFee);
      expect(entry.form.maxGasReserveNote?._tag).toBe("Pending");
      expect(entry.form.fillMax).toBeNull();
      expect(entry.form.submission._tag).toBe("StartYieldFlow");
    }
  });

  it("keeps a usable quote through a failed refresh, and never treats a disabled reserve as pending", () => {
    for (const entry of entries("2", {
      feeSimulation: AsyncResult.fail(unreachable("action-simulation"), {
        previousSuccess: Option.some(estimate),
      }),
      reserveSimulation: AsyncResult.initial(false),
    })) {
      expect(entry.form.networkFee).toMatchObject(retainedFee);
      expect(entry.form.maxGasReserveNote?._tag).toBe("Unstated");
      expect(entry.form.maxAmount).toBeNull();
    }
  });

  it("sends Review all active balances, not just those being topped up, only after rewards load", () => {
    for (const entry of entries("2", {
      campaignRewards: AsyncResult.fail(unreachable("campaign-rewards")),
    })) {
      expect(entry.form.submission).toMatchObject({
        intake: { campaignStanding: { _tag: "Unknown" } },
      });
      expect(entry.form.campaignNotice).toBeNull();
    }
    for (const entry of entries("2", {
      campaignRewards: AsyncResult.success({ items: [] }),
    })) {
      expect(entry.form.campaignNotice).toMatchObject({
        shortfall: new BigNumber("4.5"),
      });
      expect(entry.form.submission).toMatchObject({
        _tag: "StartYieldFlow",
        intake: {
          network: "ethereum",
          selectedToken: token,
          campaignStanding: { _tag: "Counted", held: "3.5" },
          request: {
            yieldId: integration.id,
            arguments: { amount: "2", inputToken: "0x" },
          },
        },
      });
    }
  });

  it("blocks a top-up into more validators than the network takes", () => {
    const { mechanics } = yieldApiYieldDtoFixture();
    const tron = yieldApiYieldFixture({
      id: "tron-trx-native-staking",
      token: { name: "Tron", symbol: "TRX", decimals: 6, network: "tron" },
      mechanics: {
        ...mechanics,
        requiresValidatorSelection: true,
        arguments: {
          ...mechanics.arguments,
          enter: {
            fields: [
              { name: "amount", label: "Amount", type: "string" },
              {
                name: "validatorAddresses",
                label: "Validators",
                type: "string",
                required: true,
                isArray: true,
              },
            ],
          },
        },
      },
    });
    const topUp = (votes: number) => {
      const [held] = Schema.decodeSync(EarnPosition)({
        yieldId: tron.id,
        balances: [
          yieldBalanceFixture({
            token: tron.token,
            validators: Array.from({ length: votes }, (_, index) =>
              yieldApiValidatorFixture({ address: `validator-${index}` })
            ),
          }),
        ],
      }).balances;
      return positionEnter({
        wallet: walletShare({ ...connectedWallet(), network: "tron" }),
        configuration: { hideGasFee: false },
        kyc: { blocking: false, loading: false },
        campaign: null,
        queries: {},
        integration: tron,
        form: { ...emptyPositionEnterForm, amount: "2" },
        balances: [held!],
        tokenBalances: AsyncResult.success([
          Schema.decodeUnknownSync(TokenBalance)({
            amount: "4",
            token: tron.token,
            availableYields: [tron.id],
          }),
        ]),
      })!.entry;
    };

    expect(topUp(5).form.submission._tag).toBe("StartYieldFlow");
    const over = topUp(6);
    expect(over.form.cta).toMatchObject({
      blocker: "TooManyValidators",
      disabled: true,
    });
    expect(over.form.submission._tag).toBe("Unavailable");
    expect(over.simulations).toEqual({ fee: null, reserve: null });
  });

  describe("into a yield the API couldn't check", () => {
    const limited = yieldApiYieldFixture({
      ...yieldApiYieldDtoFixture(),
      mechanics: {
        ...yieldApiYieldDtoFixture().mechanics,
        entryLimits: { minimum: "3", maximum: null, subsequentMinimum: "1" },
      },
    });
    const rewards = { campaignRewards: AsyncResult.success({ items: [] }) };

    it("goes by the position last read there", () => {
      for (const entry of entries("2", rewards, {
        integration: limited,
        positions: [],
        unchecked: { kept: positions },
      })) {
        expect(entry.form.minAmount).toEqual(new BigNumber("1"));
        expect(entry.form.submission).toMatchObject({
          _tag: "StartYieldFlow",
          intake: { campaignStanding: { _tag: "Counted", held: "3.5" } },
        });
      }
    });

    it("never says the wallet holds nothing there when it was never seen", () => {
      const [earn] = entries("2", rewards, {
        integration: limited,
        positions: [],
        unchecked: { unseen: [limited.id] },
      });
      expect(earn.form.minAmount).toEqual(new BigNumber("1"));
      expect(earn.form.campaignNotice).toBeNull();
      expect(earn.form.submission).toMatchObject({
        _tag: "StartYieldFlow",
        intake: { campaignStanding: { _tag: "Unknown" } },
      });

      // Checked and empty, it is a first deposit.
      const [first] = entries("2", rewards, {
        integration: limited,
        positions: [],
      });
      expect(first.form.minAmount).toEqual(new BigNumber("3"));
      expect(first.form.submission._tag).toBe("Invalid");
      const [enough] = entries("3", rewards, {
        integration: limited,
        positions: [],
      });
      expect(enough.form.campaignNotice).toMatchObject({
        _tag: "BelowCampaignMinimum",
      });
    });
  });
});
