import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, HashMap, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, Route, Router } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import { EarnPosition } from "../../../../src/domain/earn/balance.ts";
import { YieldCampaign } from "../../../../src/domain/earn/campaign.ts";
import { ConfidentialTokenBalanceKey } from "../../../../src/domain/earn/confidential-balance.ts";
import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { TokenBalance } from "../../../../src/domain/finance/models.ts";
import {
  ValidatorAddress,
  WalletAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../../src/domain/portfolio/positions.ts";
import { Token, tokenString } from "../../../../src/domain/token/token.ts";
import { EvmChainIds } from "../../../../src/domain/wallet/chain-ids.ts";
import { PositionActionsMessage as Msg } from "../../../../src/features/position-details/components/position-action-message.ts";
import { PositionActions } from "../../../../src/features/position-details/components/position-actions.ts";
import { positionDetailsSources } from "../../../../src/features/position-details/components/position-details-source.ts";
import {
  PositionDraftKey,
  ChangedPositionDraft,
} from "../../../../src/features/position-details/components/position-draft-key.ts";
import { RetryTokenBalances } from "../../../../src/features/position-details/components/position-enter-state.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { RetryValidatorReads } from "../../../../src/features/validator-selection/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { ConfidentialEntryBalance } from "../../../../src/features/yield-entry/components/confidential-entry-balance.ts";
import { validatorsAtAddressesArgs } from "../../../../src/queries/validator-directory/validator-directory.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import { yieldRoutes } from "../../../../src/services/navigation/routes.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiCampaignDtoFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
  yieldRewardRateFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { unreachable } from "../../../support/queries.ts";
import { walletPositions } from "../../../support/wallet-positions.ts";
import { connectedWallet, walletShare } from "../../../support/wallet.ts";

/** A staking yield whose exit and entry take a typed amount. */
const stakingYield = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    arguments: {
      enter: {
        fields: [
          { name: "amount", label: "Amount", required: true, type: "string" },
        ],
      },
      exit: {
        fields: [
          { name: "amount", label: "Amount", required: true, type: "string" },
        ],
      },
    },
  },
});
/** The yield, its validators chosen per position. */
const validatorYield = yieldApiYieldFixture({
  id: "ethereum-eth-lido-staking",
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    requiresValidatorSelection: true,
  },
});

const jailedValidator = yieldApiValidatorFixture({
  address: "0x1111111111111111111111111111111111111111",
  name: "Chainflow",
  status: "jailed",
});
const jailed = Schema.decodeSync(EarnValidator)(jailedValidator);
const everstake = Schema.decodeSync(EarnValidator)(
  yieldApiValidatorFixture({
    address: "0x2222222222222222222222222222222222222222",
    name: "Everstake",
    preferred: true,
  })
);

const token = stakingYield.token;

/** A confidential vault entered with USDC or its confidential wrapper. */
const vault = confidentialYieldFixture({
  inputTokens: [confidentialFixture.usdc, confidentialFixture.cUsdc],
});
const cUsdc = Schema.decodeSync(Token)(confidentialFixture.cUsdc);
const owner = Schema.decodeSync(WalletAddress)(connectedWallet().address);
/** One USDC deposited in the vault, its shares in the clear. */
const vaultPosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "1",
      amountUsd: "1",
      token: confidentialFixture.usdc,
      type: "active",
    }),
  ],
  outputTokenBalance: null,
  yieldId: vault.id,
});

/** Two ETH staked, with rewards to claim. */
const claimablePosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({ amount: "2", amountUsd: "5", token, type: "active" }),
    yieldBalanceFixture({
      amount: "0.1",
      amountUsd: "0.2",
      token,
      type: "claimable",
      pendingActions: [
        { intent: "manage", passthrough: "claim", type: "CLAIM_REWARDS" },
      ],
    }),
  ],
  outputTokenBalance: null,
  yieldId: stakingYield.id,
});

/** A stake with a jailed validator, offering to move it to another. */
const jailedPosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "1",
      amountUsd: "2",
      token,
      type: "active",
      validator: jailedValidator,
      pendingActions: [
        {
          intent: "manage",
          passthrough: "redelegate",
          type: "RESTAKE",
          arguments: {
            fields: [
              {
                name: "validatorAddress",
                label: "Validator",
                type: "address",
                required: true,
              },
            ],
          },
        },
      ],
    }),
  ],
  outputTokenBalance: null,
  yieldId: validatorYield.id,
});

type Input = Omit<Component.Props<typeof PositionActions>, "position"> & {
  readonly now: DateTime.Utc | null;
};

/** Supply exactly the projection the page passes on each refresh. */
const actionProps = (
  { now, ...input }: Input,
  integration: typeof stakingYield,
  position: EarnPosition | null,
  campaigns: ReadonlyArray<YieldCampaign> = [],
  campaignRewards: Parameters<
    typeof positionDetailsSources
  >[0]["queries"]["campaignRewards"] = AsyncResult.initial(true)
): Component.Props<typeof PositionActions> => ({
  ...input,
  position: positionDetailsSources({
    props: input,
    now,
    queries: {
      opportunity: AsyncResult.success(integration),
      providers: AsyncResult.success(new Map()),
      campaigns: AsyncResult.success(campaigns),
      handles: AsyncResult.success(new Map()),
      positions:
        position === null
          ? AsyncResult.initial(true)
          : AsyncResult.success(walletPositions([position])),
      prices: AsyncResult.initial(true),
      cancels: AsyncResult.initial(),
      rewardsSummary: AsyncResult.initial(true),
      campaignRewards,
    },
  }),
});

const props: Input = {
  integrationId: stakingYield.id,
  balanceId: "default",
  transitionTabs: false,
  now: null,
  selectValidator: null,
  revealing: false,
  revealFailed: false,
};

const jailedProps: Input = {
  ...props,
  balanceId: BalanceDataKey.make(`validator::${jailed.address}`),
};

const connectedOn = (integration: typeof stakingYield) =>
  walletShare({
    ...connectedWallet(),
    network:
      integration.network === "ethereum-sepolia"
        ? "ethereum-sepolia"
        : "ethereum",
  });

/** The actions with a connected wallet, the position loaded. */
const actions = (
  input: Input,
  integration: typeof stakingYield,
  position: typeof claimablePosition,
  campaigns: ReadonlyArray<YieldCampaign> = []
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(
      PositionActions,
      actionProps(input, integration, position, campaigns)
    );
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, connectedOn(integration))
      .keepPending("tokenBalances")
      .keepPending("entryPrices");
  });

/** The shell receives the edit for this wallet, not a transaction or live quote. */
const savedDraft = <
  S extends {
    readonly current: { readonly sent: ReadonlyArray<Component.Send> };
    sent: (provider: typeof PositionDraftKey, message: never) => unknown;
  },
>(
  s: S
): S => {
  const message = s.current.sent[0]?.message;
  if (!Schema.is(ChangedPositionDraft)(message))
    throw new Error("Missing position draft");
  assert.deepStrictEqual(message.draft.owner, {
    address: owner.toLowerCase(),
    network:
      message.draft.integrationId === vault.id
        ? "ethereum-sepolia"
        : "ethereum",
  });
  s.sent(PositionDraftKey, message as never);
  return s;
};

/** The Reviews the actions lead to. */
const isReviewRoute = Schema.is(
  Route.union({
    PositionManageReview: yieldRoutes.PositionManageReview,
    PositionExitReview: yieldRoutes.PositionExitReview,
    PositionStakeReview: yieldRoutes.PositionStakeReview,
  })
);

/** The Review the last pending push leads to. */
const pushed = (
  s: Readonly<{
    pending: ReadonlyArray<{ command: { name: string; args: unknown } }>;
  }>
) => {
  const args = s.pending.findLast(
    ({ command }) => command.name === "effect/ui/Router/Push"
  )?.command.args;
  return typeof args === "object" &&
    args !== null &&
    "route" in args &&
    isReviewRoute(args.route)
    ? args.route
    : undefined;
};

/** The Manage intake the last pending push hands its Review. */
const manageIntake = (s: Parameters<typeof pushed>[0]) => {
  const route = pushed(s);
  return route?._tag === "PositionManageReview"
    ? route.search.intake
    : undefined;
};

describe("PositionActions", () => {
  it.effect(
    "runs a claim straight to its Review, its intake in the search",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(props, stakingYield, claimablePosition);
        s.send(Msg.PressedPendingAction({ offerId: "CLAIM_REWARDS-claim" }));
        assert.deepStrictEqual(pushed(s)?.params, {
          integrationId: stakingYield.id,
          balanceId: "default",
        });
        const intake = manageIntake(s);
        assert.strictEqual(intake?.balanceType, "claimable");
        assert.strictEqual(intake?.request.action, "CLAIM_REWARDS");
        assert.strictEqual(intake?.network, "ethereum");
        s.expectExact(TrackEvent, Router.Push)
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "opens the validators of a move, leaving out the one it leaves, and reviews one move however often a validator is chosen",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(jailedProps, validatorYield, jailedPosition);
        s.keepPending("exitFee").send(
          Msg.PressedPendingAction({ offerId: "RESTAKE-redelegate" })
        );
        assert.deepStrictEqual(s.model.selection?.excluded, [jailed.key]);
        assert.deepStrictEqual(s.model.selection?.chosen, []);
        s.expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop)
          .loaded("validators", [{ items: [jailed, everstake], next: null }])
          .send(Msg.ChoseValidator({ key: everstake.key }));
        const intake = manageIntake(s);
        assert.deepStrictEqual(intake?.redelegatesTo, [everstake.address]);
        assert.deepStrictEqual(intake?.validatorAddresses, [jailed.address]);
        savedDraft(s);
        // The selection stays open until Review replaces the page, and
        // starts nothing more meanwhile.
        s.expectExact(TrackEvent, Router.Push)
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated")
          .send(Msg.ChoseValidator({ key: everstake.key }))
          .expectNone();
        assert.isTrue(s.model.starting);
        assert.isNotNull(s.model.selection);
      })
  );

  it.effect(
    "opens a deep-linked selection over the page, until it is closed",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(
          { ...jailedProps, selectValidator: "RESTAKE" },
          validatorYield,
          jailedPosition
        );
        // The selection reads its validators as soon as it shows.
        s.keepPending("exitFee")
          .loaded("validators", [{ items: [everstake], next: null }])
          .send(Msg.ClosedValidators());
        assert.isTrue(s.model.explicit);
        assert.isNull(s.model.selection);
      })
  );

  it.effect(
    "exits with the typed amount, an unusable amount only marking the form",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(props, stakingYield, claimablePosition);
        s.send(Msg.ChangedExitAmount({ value: "0" }))
          .pipe(savedDraft)
          .send(Msg.PressedExit());
        assert.isTrue(s.model.exit.submitted);
        s.expectNone()
          .send(Msg.ChangedExitAmount({ value: "1.5" }))
          .pipe(savedDraft)
          .keepPending("exitFee")
          .send(Msg.PressedExit());
        // This position's Exit Review, with the exit as its intake.
        const route = pushed(s);
        assert.strictEqual(route?._tag, "PositionExitReview");
        assert.deepStrictEqual(route?.params, {
          integrationId: stakingYield.id,
          balanceId: "default",
        });
        assert.deepStrictEqual(
          route?._tag === "PositionExitReview"
            ? route.search.intake
            : undefined,
          {
            request: {
              address: owner,
              yieldId: stakingYield.id,
              arguments: { amount: "1.5" },
            },
            unstakeToken: token,
            receiveToken: null,
            network: "ethereum",
          }
        );
        s.expectExact(Router.Push).resolve(Router.Push, "navigated");
      })
  );

  it.effect("fills the exit with the most it allows on Max", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.PressedExitMax())
        .pipe(savedDraft)
        .keepPending("exitFee")
        .expectExact(TrackEvent)
        .resolve(TrackEvent, Component.noop);
      assert.isTrue(s.model.exit.useMax);
    })
  );

  it.effect("switches between the exit and entering further", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.SelectedAction({ action: "enter" })).pipe(savedDraft);
      assert.strictEqual(s.model.chosen, "enter");
    })
  );

  it.effect("asks the page to reveal a confidential position", () =>
    Effect.gen(function* () {
      const s = yield* actions(props, stakingYield, claimablePosition);
      s.send(Msg.PressedReveal()).emitted({ _tag: "PressedReveal" });
    })
  );
});

/** A campaign running on the staking yield at `campaignNow`. */
const campaign = Schema.decodeUnknownSync(YieldCampaign)(
  yieldApiCampaignDtoFixture({ yieldId: stakingYield.id })
);
const campaignNow = DateTime.makeUnsafe("2026-12-14T00:00:00.000Z");

/** The wallet's scan: ten of the yield's token. */
const tenOfYieldToken = Schema.decodeUnknownSync(Schema.Array(TokenBalance))([
  {
    amount: "10",
    availableYields: [stakingYield.id],
    token: Schema.encodeSync(Token)(token),
  },
]);

/** The Stake intake the last pending push hands its Review. */
const stakeIntake = (s: Parameters<typeof pushed>[0]) => {
  const route = pushed(s);
  return route?._tag === "PositionStakeReview"
    ? route.search.intake
    : undefined;
};

describe("PositionActions entering further", () => {
  it.effect(
    "hands Review what the wallet holds toward the yield's campaign, unknown while its rewards load",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(
          { ...props, now: campaignNow },
          stakingYield,
          claimablePosition,
          [campaign]
        );
        s.loaded("tokenBalances", tenOfYieldToken)
          .keepPending("reserveSimulation")
          .send(Msg.SelectedAction({ action: "enter" }))
          .pipe(savedDraft)
          .send(Msg.ChangedEnterAmount({ value: "1" }))
          .pipe(savedDraft)
          .keepPending("feeSimulation")
          .send(Msg.PressedEnter());
        // This position's Stake Review, with the entry as its intake.
        assert.deepStrictEqual(pushed(s)?.params, {
          integrationId: stakingYield.id,
          balanceId: "default",
        });
        assert.deepStrictEqual(stakeIntake(s)?.request, {
          address: owner,
          yieldId: stakingYield.id,
          arguments: { amount: "1", inputToken: "0x" },
        });
        assert.strictEqual(stakeIntake(s)?.network, "ethereum");
        assert.deepStrictEqual(stakeIntake(s)?.campaignStanding, {
          _tag: "Unknown",
        });
        // The rewards list no campaign balance yet: the live balance counts.
        s.expectExact(Router.Push)
          .resolve(Router.Push, "navigated")
          .props(
            actionProps(
              { ...props, now: campaignNow },
              stakingYield,
              claimablePosition,
              [campaign],
              AsyncResult.success({ items: [] })
            )
          )
          .send(Msg.PressedEnter());
        assert.deepStrictEqual(stakeIntake(s)?.campaignStanding, {
          _tag: "Counted",
          held: "2",
        });
        s.expectExact(Router.Push).resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "reveals a confidential entry token's balance, says when it failed, and hides it again",
    () =>
      Effect.gen(function* () {
        const s = yield* actions(
          { ...props, integrationId: vault.id },
          vault,
          vaultPosition
        );
        s.send(Msg.SelectedEnterToken({ id: tokenString(cUsdc) }))
          .pipe(savedDraft)
          .keepPending("revealed")
          .send(Msg.PressedRevealTokenBalance())
          .expectExact(ConfidentialEntryBalance);
        assert.deepStrictEqual(s.pending.at(-1)?.command.args, {
          owner,
          token: cUsdc,
          chainId: EvmChainIds.EthereumSepolia,
        });
        assert.strictEqual(s.model.tokenReveal, "revealing");
        s.resolve(ConfidentialEntryBalance, "declined");
        assert.strictEqual(s.model.tokenReveal, "failed");
        s.send(Msg.PressedRevealTokenBalance())
          .expectExact(ConfidentialEntryBalance)
          .resolve(ConfidentialEntryBalance, "failed");
        assert.strictEqual(s.model.tokenReveal, "failed");
        s.send(Msg.PressedRevealTokenBalance())
          .expectExact(ConfidentialEntryBalance)
          .resolve(ConfidentialEntryBalance, "revealed")
          .send(Msg.PressedHideTokenBalance())
          .expectExact(ConfidentialEntryBalance);
        assert.deepInclude(s.pending.at(-1)?.command.args, { chainId: null });
        assert.strictEqual(s.model.tokenReveal, "idle");
        s.resolve(ConfidentialEntryBalance, "hidden");
        assert.strictEqual(s.model.tokenReveal, "idle");
      })
  );
});

/** The actions as a user sees them, with a connected wallet. */
const view = (
  input: Input,
  integration: typeof stakingYield,
  position: EarnPosition | null,
  campaigns: ReadonlyArray<YieldCampaign> = [],
  host: HostInput = { apiKey: "key" }
) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(
      PositionActions,
      actionProps(input, integration, position, campaigns)
    );
    return s
      .shared(WidgetInstanceKey, yield* instanceShare(host))
      .shared(WalletKey, connectedOn(integration));
  });

/** A vault deposit whose shares are encrypted until their owner reveals them. */
const encryptedPosition = Schema.decodeSync(EarnPosition)({
  balances: [
    yieldBalanceFixture({
      amount: "0",
      amountRaw: "0",
      isEncrypted: true,
      shareAmount: "0",
      shareAmountRaw: `0x${"ab".repeat(32)}`,
      shareToken: confidentialFixture.cShare,
      token: confidentialFixture.cUsdc,
      type: "active",
    }),
  ],
  outputTokenBalance: null,
  yieldId: vault.id,
});

/** A vault whose own token is its confidential wrapper. */
const wrapperVault = confidentialYieldFixture({
  status: { enter: true, exit: false },
  token: confidentialFixture.cUsdc,
  tokens: [confidentialFixture.cUsdc],
});

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

describe("PositionActions view", () => {
  it.effect("holds the actions' place while the position loads", () =>
    Effect.gen(function* () {
      const s = yield* view(props, stakingYield, null);
      s.keepPending("tokenBalances")
        .keepPending("entryPrices")
        .expect(Locator.testId("position-details-skeleton"))
        .toExist();
    })
  );

  it.effect("says when the position offers nothing to do", () =>
    Effect.gen(function* () {
      const closed = {
        ...stakingYield,
        status: { ...stakingYield.status, enter: false, exit: false },
      };
      const s = yield* view(
        props,
        closed,
        Schema.decodeSync(EarnPosition)({
          balances: [yieldBalanceFixture({ token, type: "active" })],
          outputTokenBalance: null,
          yieldId: closed.id,
        })
      );
      s.expect(Locator.text("No actions available")).toExist();
    })
  );

  it.effect(
    "leads with the rewards to claim, then sets the exit apart, disabled until an amount is typed",
    () =>
      Effect.gen(function* () {
        const exitOnly = {
          ...stakingYield,
          status: { ...stakingYield.status, enter: false },
        };
        const s = yield* view(props, exitOnly, claimablePosition);
        s.expect(button("Claim"))
          .toExist()
          .expect(Locator.text("Manage position"))
          .toExist()
          .expect(button("Enter an amount"))
          .toBeDisabled()
          .click(button("Claim"))
          .expectExact(TrackEvent, Router.Push)
          .resolve(TrackEvent, Component.noop)
          .resolve(Router.Push, "navigated");
      })
  );

  it.effect(
    "asks to decrypt an encrypted position before withdrawing, and says a reveal failed",
    () =>
      Effect.gen(function* () {
        const s = yield* view(
          { ...props, integrationId: vault.id, revealFailed: true },
          { ...vault, status: { ...vault.status, enter: false } },
          encryptedPosition
        );
        s.expect(
          Locator.text("Your balance is encrypted. Decrypt it to withdraw.")
        )
          .toExist()
          .expect(Locator.text("Could not reveal the balance. Try again."))
          .toExist()
          .click(button("Decrypt"))
          .emitted({ _tag: "PressedReveal" });
      })
  );

  it.effect(
    "projects the active stake and its earnings, never the rewards to claim",
    () =>
      Effect.gen(function* () {
        const s = yield* view(
          props,
          {
            ...stakingYield,
            rewardRate: yieldRewardRateFixture({ total: 0.05 }),
            status: { ...stakingYield.status, enter: false },
          },
          claimablePosition
        );
        s.click(button("Max"))
          .pipe(savedDraft)
          .keepPending("exitFee")
          .expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop)
          .expect(Locator.text("2 → 0 ETH"))
          .toExist()
          .expect(Locator.text("0.1 → 0 ETH"))
          .toExist();
      })
  );

  it.effect(
    "masks a confidential entry token's balance until its owner reveals it, then offers to hide it",
    () =>
      Effect.gen(function* () {
        const s = yield* view(
          { ...props, integrationId: wrapperVault.id },
          wrapperVault,
          vaultPosition
        );
        s.loaded("tokenBalances", [])
          .keepPending("entryPrices")
          .keepPending("revealed")
          .expect(Locator.text("•••• cUSDC"))
          .toExist()
          .expect(button("Max"))
          .toBeAbsent()
          .click(button("Reveal"))
          .expectExact(ConfidentialEntryBalance)
          .expect(button("Revealing…"))
          .toBeDisabled()
          .resolve(ConfidentialEntryBalance, "declined")
          .click(button("Retry"))
          .expectExact(ConfidentialEntryBalance)
          .resolve(ConfidentialEntryBalance, "failed")
          .click(button("Retry"))
          .expectExact(ConfidentialEntryBalance)
          .resolve(ConfidentialEntryBalance, "revealed")
          .loaded("revealed", {
            handles: new Map(),
            tokenBalances: HashMap.make([
              new ConfidentialTokenBalanceKey({ owner, token: cUsdc }),
              5_000_000n,
            ]),
          })
          .expect(Locator.text("5 cUSDC available"))
          .toExist()
          .expect(Locator.text("Est. active balance"))
          .toBeAbsent()
          .expect(button("Max"))
          .toExist()
          .expect(button("Hide"))
          .toExist();
      })
  );

  for (const amountUsd of [null, "0"]) {
    it.effect(`shows no value for an exit priced at ${amountUsd}`, () =>
      Effect.gen(function* () {
        const s = yield* view(
          props,
          {
            ...stakingYield,
            status: { ...stakingYield.status, enter: false },
          },
          Schema.decodeSync(EarnPosition)({
            balances: [
              yieldBalanceFixture({
                amount: "2",
                amountUsd,
                token,
                type: "active",
              }),
            ],
            outputTokenBalance: null,
            yieldId: stakingYield.id,
          })
        );
        const usd = Locator.text("$");
        s.expect(usd)
          .toBeAbsent()
          .click(button("Max"))
          .pipe(savedDraft)
          .keepPending("exitFee")
          .expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop)
          .expect(usd)
          .toBeAbsent();
      })
    );
  }

  it.effect("says the balance can't be read, and reads it again on Retry", () =>
    Effect.gen(function* () {
      const s = yield* view(
        props,
        {
          ...stakingYield,
          status: { ...stakingYield.status, exit: false },
        },
        claimablePosition
      );
      s.keepPending("entryPrices")
        .loadFailed("tokenBalances", unreachable("token-balances-scan"))
        .expect(button("Couldn't load your balance"))
        .toBeDisabled()
        .click(button("Try again"))
        .expectExact(
          RetryTokenBalances.make({
            address: owner.toLowerCase(),
            network: "ethereum",
          } as never)
        )
        .resolve(RetryTokenBalances, Component.noop)
        .loaded("tokenBalances", tenOfYieldToken)
        .keepPending("reserveSimulation")
        .expect(button("Try again"))
        .toBeAbsent()
        .expect(Locator.text("10 ETH available"))
        .toExist();
    })
  );

  it.effect("notes the yield's campaign among the entry's notes", () =>
    Effect.gen(function* () {
      const entryOnly = {
        ...stakingYield,
        status: { ...stakingYield.status, exit: false },
      };
      const s = yield* view(
        { ...props, now: campaignNow },
        entryOnly,
        claimablePosition,
        [campaign]
      );
      s.loaded("tokenBalances", tenOfYieldToken)
        .keepPending("entryPrices")
        .keepPending("reserveSimulation")
        .expect(Locator.text("Extra campaign rewards"))
        .toExist();
    })
  );
});

describe("PositionActions Exit Receive Token", () => {
  const usds = {
    ...stakingYield.token,
    address: "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
    name: "USDS",
    symbol: "USDS",
  };
  const usdc = {
    ...stakingYield.token,
    address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
    name: "USD Coin",
    symbol: "USDC",
  };
  /** A savings vault paying its exit out in USDS or USDC. */
  const savings = yieldApiYieldFixture({
    id: "ethereum-usds-sky-savings",
    inputTokens: [usds, usdc],
    outputToken: {
      ...stakingYield.token,
      address: "0x3333333333333333333333333333333333333333",
      name: "Savings USDS",
      symbol: "sUSDS",
    },
    providerId: "sky",
    token: usds,
    tokens: [usds],
    status: { enter: false, exit: true },
    mechanics: {
      ...yieldApiYieldDtoFixture().mechanics,
      arguments: {
        enter: { fields: [] },
        exit: {
          fields: [
            { label: "Amount", name: "amount", required: true, type: "string" },
            {
              label: "Output Token",
              name: "outputToken",
              options: [usds.address, usdc.address],
              required: false,
              type: "string",
            },
          ],
        },
      },
    },
  });
  const savingsPosition = Schema.decodeSync(EarnPosition)({
    balances: [yieldBalanceFixture({ token: usds, type: "active" })],
    outputTokenBalance: null,
    yieldId: savings.id,
  });

  it.effect(
    "chooses the token the exit pays out in from a sheet, and says what it pays",
    () =>
      Effect.gen(function* () {
        const s = yield* view(
          { ...props, integrationId: savings.id },
          savings,
          savingsPosition
        );
        s.expect(Locator.testId("position-details-exit-receive-token"))
          .toHaveText(/USDS/)
          .expect(Locator.testId("position-details-exit-receive-token-note"))
          .toBeAbsent()
          .click(Locator.testId("position-details-exit-receive-token"))
          .expectExact(TrackEvent)
          .resolve(TrackEvent, Component.noop)
          .expect(Locator.text("0xa0b8\u2026eb48"))
          .toExist()
          .click(HtmlLocator.role("option", { name: /USDC/ }))
          .pipe(savedDraft)
          .expect(Locator.testId("position-details-exit-receive-token"))
          .toHaveText(/USDC/)
          .expect(Locator.text("You will receive USDC when you withdraw."))
          .toExist();
      })
  );
});

describe("PositionActions validators under a Validator Policy", () => {
  const apiPreferred = Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address: "api-preferred", preferred: true })
  );
  const others = Array.from({ length: 150 }, (_, index) =>
    Schema.decodeSync(EarnValidator)(
      yieldApiValidatorFixture({ address: `validator-${index}` })
    )
  );
  const named = (addresses: ReadonlyArray<string>) =>
    validatorsAtAddressesArgs({
      addresses: addresses.map((address) => ValidatorAddress.make(address)),
      status: "active",
      yieldId: validatorYield.id,
    });
  /** A deep-linked move of the jailed validator's stake, its sheet open. */
  const moving = (validators: NonNullable<HostInput["validatorsConfig"]>) =>
    // Closed to exits, the yield shows one amount form, without tabs.
    view(
      { ...jailedProps, selectValidator: "RESTAKE" },
      { ...validatorYield, status: { enter: true, exit: false } },
      jailedPosition,
      [],
      { apiKey: "key", validatorsConfig: validators }
    ).pipe(
      Effect.map((s) =>
        s
          .keepPending("tokenBalances")
          .keepPending("entryPrices")
          .keepPending("exitFee")
      )
    );
  const listed = (s: {
    readonly all: (locator: Locator.Locator) => ReadonlyArray<Locator.Node>;
  }) =>
    s
      .all(HtmlLocator.role("option"))
      .map((node) => node.attrs?.["data-testid"]);
  const argsOf = (
    s: {
      readonly current: {
        readonly queryInfo: () => ReadonlyArray<{
          name: string;
          args: unknown;
        }>;
      };
    },
    name: string
  ) => s.current.queryInfo().find((info) => info.name === name)?.args;

  it.effect(
    "lists the policy's preferred validators first on the first page and skips them on later ones",
    () =>
      Effect.gen(function* () {
        const preferred = ["validator-120", "validator-3"];
        const s = yield* moving({
          ethereum: { preferred, preferredOrder: "listed" },
        });
        const [batch] = named(preferred);
        if (batch === undefined) throw new Error("No lookup batch");
        assert.include(argsOf(s, "validators"), { status: "active" });

        s.loaded("namedValidators", batch, [others[120]!, others[3]!])
          .loaded("validators", [
            {
              items: [apiPreferred, ...others.slice(0, 100)],
              next: { list: 100, name: null, address: null },
            },
            { items: others.slice(100), next: null },
          ])
          .click(button("View all"));

        // The list's window shows its first rows; the second page's
        // validator-120 lists only once, up front.
        const keys = listed(s);
        assert.deepStrictEqual(keys.slice(0, 5), [
          "validator-120",
          "validator-3",
          "api-preferred",
          "validator-0",
          "validator-1",
        ]);
        assert.strictEqual(
          keys.filter((key) => key === "validator-120").length,
          1
        );
      })
  );

  it.effect("lists exactly the allowed validators, in the policy's order", () =>
    Effect.gen(function* () {
      const allowed = ["validator-120", "validator-7"];
      const s = yield* moving({ ethereum: { allowed } });
      const [batch] = named(allowed);
      if (batch === undefined) throw new Error("No lookup batch");
      assert.isUndefined(argsOf(s, "validators"));

      s.loaded("namedValidators", batch, [others[7]!, others[120]!]);

      assert.deepStrictEqual(listed(s), allowed);
    })
  );

  it.effect(
    "reads a search on past pages holding only validators it can't offer",
    () =>
      Effect.gen(function* () {
        const page = (offset: number) => ({
          list: null,
          name: offset,
          address: null,
        });
        const s = yield* moving({ ethereum: { blocked: ["validator-1"] } });
        const nothingFound = Locator.text("No validators found");
        s.loaded("validators", [{ items: others.slice(2, 5), next: null }])
          .type(
            HtmlLocator.role("combobox", {
              name: "Search for validators by address or name",
            }),
            "chainflow"
          )
          // The validator the stake leaves, then one the host blocks.
          .loaded("searchedValidators", [{ items: [jailed], next: page(1) }])
          .expect(nothingFound)
          .toBeAbsent()
          .loadedMore("searchedValidators", {
            items: [others[1]!],
            next: page(2),
          })
          .expect(nothingFound)
          .toBeAbsent()
          .loadedMore("searchedValidators", {
            items: [others[7]!],
            next: null,
          });
        assert.deepStrictEqual(listed(s), ["validator-7"]);
      })
  );

  it.effect("reads the whole list on past a page it can't offer", () =>
    Effect.gen(function* () {
      const s = yield* moving({ ethereum: { blocked: ["validator-1"] } });
      s.loaded("validators", [
        {
          items: [others[1]!],
          next: { list: 100, name: null, address: null },
        },
      ])
        .click(button("View all"))
        .loadedMore("validators", { items: [others[7]!], next: null });
      assert.deepStrictEqual(listed(s), ["validator-7"]);
    })
  );

  const retry = button("Try again");
  const page = (offset: number) => ({
    list: offset,
    name: null,
    address: null,
  });

  it.effect("says the whole list couldn't be loaded, with Retry", () =>
    Effect.gen(function* () {
      const s = yield* moving({ ethereum: { blocked: ["validator-1"] } });
      s.loaded("validators", [{ items: [others[1]!], next: page(100) }])
        .click(button("View all"))
        .loadMoreFailed("validators", unreachable("validators"))
        .expect(Locator.text("Couldn't load validators"))
        .toExist()
        .expect(Locator.text("No validators available"))
        .toBeAbsent()
        .click(retry)
        .expect(retry)
        .toBeAbsent()
        .loadedMore("validators", { items: [others[7]!], next: null });
      assert.deepStrictEqual(listed(s), ["validator-7"]);
    })
  );

  it.effect("keeps the validators it has when the rest fail to load", () =>
    Effect.gen(function* () {
      const preferred = ["validator-2"];
      const s = yield* moving({ ethereum: { preferred } });
      const [batch] = named(preferred);
      if (batch === undefined) throw new Error("No lookup batch");
      s.loaded("namedValidators", batch, [others[2]!])
        .loadFailed("validators", unreachable("validators"))
        .expect(Locator.text("Couldn't load more validators"))
        .toExist();
      assert.deepStrictEqual(listed(s), ["validator-2"]);

      s.click(retry)
        .loaded("validators", [{ items: [others[7]!], next: null }])
        .expect(retry)
        .toBeAbsent()
        .click(button("View all"));
      assert.deepStrictEqual(listed(s), ["validator-2", "validator-7"]);
    })
  );

  it.effect("says the validators the host names couldn't be loaded", () =>
    Effect.gen(function* () {
      const allowed = ["validator-7"];
      const s = yield* moving({ ethereum: { allowed } });
      const [batch] = named(allowed);
      if (batch === undefined) throw new Error("No lookup batch");
      s.loadFailed("namedValidators", batch, unreachable("validators"))
        .expect(Locator.text("Couldn't load validators"))
        .toExist()
        .expect(Locator.text("No validators available"))
        .toBeAbsent()
        .click(retry)
        .expectExact(
          RetryValidatorReads.make({ lookups: [batch], preferredOf: null })
        )
        .resolve(RetryValidatorReads, Component.noop)
        .loaded("namedValidators", batch, [others[7]!])
        .expect(retry)
        .toBeAbsent();
      assert.deepStrictEqual(listed(s), allowed);
    })
  );

  it.effect("keeps the directory's beside named ones that fail to load", () =>
    Effect.gen(function* () {
      const preferred = ["validator-120"];
      const s = yield* moving({ ethereum: { preferred } });
      const [batch] = named(preferred);
      if (batch === undefined) throw new Error("No lookup batch");
      s.loaded("validators", [{ items: [others[2]!], next: null }])
        .loadFailed("namedValidators", batch, unreachable("validators"))
        .expect(Locator.text("Couldn't load more validators"))
        .toExist();
      assert.deepStrictEqual(listed(s), ["validator-2"]);
    })
  );

  it.effect("reads the list on once a search that held it up is cleared", () =>
    Effect.gen(function* () {
      const s = yield* moving({ ethereum: { blocked: ["validator-1"] } });
      const search = HtmlLocator.role("combobox", {
        name: "Search for validators by address or name",
      });
      const blockedPage = { items: [others[1]!], next: page(100) };
      s.loaded("validators", [blockedPage])
        .click(button("View all"))
        .keepPending("validators")
        .type(search, "chainflow")
        .loadedMore("validators", blockedPage)
        .loaded("searchedValidators", [{ items: [], next: null }])
        .type(search, "")
        .loadedMore("validators", { items: [others[7]!], next: null });
      assert.deepStrictEqual(listed(s), ["validator-7"]);
    })
  );

  it.effect("reads the list on once the host blocks every one it holds", () =>
    Effect.gen(function* () {
      const s = yield* moving({});
      s.loaded("validators", [{ items: [others[1]!], next: page(100) }])
        .click(button("View all"))
        .shared(
          WidgetInstanceKey,
          yield* instanceShare({
            apiKey: "key",
            validatorsConfig: { ethereum: { blocked: ["validator-1"] } },
          })
        )
        .loadedMore("validators", { items: [others[7]!], next: null });
      assert.deepStrictEqual(listed(s), ["validator-7"]);
    })
  );
});
