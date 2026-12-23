import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import {
  addressOnlyValidator,
  EarnValidator,
} from "../../../src/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../src/domain/earn/yield-schema.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import { Prices } from "../../../src/domain/finance/prices.ts";
import {
  ActionId,
  ValidatorAddress,
} from "../../../src/domain/identity/identifiers.ts";
import { TrackEvent } from "../../../src/features/tracking/views.ts";
import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import { PlanReviewConversion } from "../../../src/features/yield-transaction-flow/components/confidential-handoff.ts";
import {
  CheckPreviewExpiry,
  PreviewYieldAction,
  ReviewEvents,
  ReviewMessage,
  ReviewPage,
} from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import {
  confidentialPreparationOf,
  type YieldFlowIntake,
} from "../../../src/features/yield-transaction-flow/model/review.ts";
import { validatorsAtAddressesArgs } from "../../../src/queries/validator-directory/validator-directory.ts";
import { yieldApiValidatorFixture } from "../../fixtures/index.ts";
import { instanceShare } from "../../support/instance-share.ts";
import { unreachable } from "../../support/queries.ts";
import {
  claimFlow,
  enterFlow,
  enterIntake,
  exitFlow,
  owner,
  previewedAction,
  stake,
  subject,
  vault,
  vaultAction,
  vaultEnterFlow,
  vaultExitFlow,
} from "./fixtures.ts";

const previewSubscription = 'preview:"allowed"';
const action = previewedAction();
const previewedAt = DateTime.makeUnsafe("2026-01-01T00:00:00Z");
const prices = new Prices(new Map());

const kycYield: EarnYieldWithProvider = {
  ...stake,
  mechanics: {
    ...stake.mechanics,
    requirements: { ...stake.mechanics.requirements, kycRequired: true },
  },
};

/** The owner's Review, with nothing outside it stopping Confirm. */
const unblocked = { owner, closed: false, walletUnanswered: false };

/** An entry's Review with its yield and the reads beside it loaded. */
const reviewOf = (
  yieldDto: EarnYieldWithProvider,
  host: Parameters<typeof instanceShare>[0] = { apiKey: "key" }
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(ReviewPage, {
      flow: enterFlow(),
      ...unblocked,
    });
    s.shared(WidgetInstanceKey, yield* instanceShare(host))
      .loaded("opportunity", yieldDto)
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("prices", prices);
    return s;
  });

describe("Yield Review", () => {
  it.effect(
    "never previews a cached description or a refreshing opportunity",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(ReviewPage, {
          flow: enterFlow(),
          ...unblocked,
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .keepPending("opportunity")
          .loaded("providers", new Map())
          .loaded("campaigns", []);
        s.send(
          ReviewMessage.ReadEntry({
            entry: {
              name: stake.metadata.name,
              providerId: stake.providerId,
              type: "staking",
            },
          })
        );
        assert.notInclude(s.subscriptions, previewSubscription);
        s.send(ReviewMessage.AllowedPreview()).expectNone();
        s.loaded("opportunity", stake, { waiting: true }).loaded(
          "prices",
          prices
        );
        assert.notInclude(s.subscriptions, previewSubscription);
        s.send(ReviewMessage.AllowedPreview()).expectNone();
        s.loaded("opportunity", stake);
        assert.include(s.subscriptions, previewSubscription);
      })
  );

  it.effect("hands off the preview only after the gas check settles", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(stake);
      assert.include(s.subscriptions, previewSubscription);

      s.send(ReviewMessage.AllowedPreview()).expectExact(PreviewYieldAction);
      s.resolve(PreviewYieldAction, { _tag: "Previewed", action, previewedAt });
      assert.notInclude(s.subscriptions, previewSubscription);
      s.keepPending("gasBalances").send(ReviewMessage.PressedConfirm());
      s.loaded("gasBalances", [], { waiting: true });
      s.send(ReviewMessage.PressedConfirm()).expectNone();
      s.loaded("gasBalances", []);

      s.send(ReviewMessage.PressedConfirm());
      s.resolve(CheckPreviewExpiry, false);
      s.emitted(
        ReviewEvents.Confirmed({
          action,
          previewedAt,
          preparation: null,
          subject: { ...subject, prices },
        })
      );
    })
  );

  it.effect(
    "prepares an expired preview again once, however often Confirm is pressed",
    () =>
      Effect.gen(function* () {
        const s = yield* reviewOf(stake);
        s.send(ReviewMessage.AllowedPreview()).resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action,
          previewedAt,
        });
        s.loaded("gasBalances", []);

        s.send(ReviewMessage.PressedConfirm())
          .expectExact(CheckPreviewExpiry)
          .keepPending(CheckPreviewExpiry)
          .send(ReviewMessage.PressedConfirm())
          .expectExact(CheckPreviewExpiry)
          .resolve(CheckPreviewExpiry, true)
          .expectExact(PreviewYieldAction)
          .keepPending(PreviewYieldAction)
          .send(ReviewMessage.PressedConfirm())
          .expectExact(PreviewYieldAction);
        const fresh = { ...action, id: ActionId.make("fresh") };
        s.resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action: fresh,
          previewedAt,
        });
        s.emitted(
          ReviewEvents.Confirmed({
            action: fresh,
            previewedAt,
            preparation: null,
            subject: { ...subject, prices },
          })
        );
      })
  );

  it.effect.each(["zerion", "default"] as const)(
    "compares the additional info only where it shows it (%s)",
    (variant) =>
      Effect.gen(function* () {
        const s = yield* reviewOf(stake, { apiKey: "key", variant });
        const previewed = { _tag: "Previewed", action, previewedAt } as const;
        // Only the additional info says how long staking takes to earn.
        const slower = {
          ...stake,
          mechanics: { ...stake.mechanics, warmupPeriod: { seconds: 864000 } },
        };
        s.send(ReviewMessage.AllowedPreview()).resolve(
          PreviewYieldAction,
          previewed
        );
        s.loaded("gasBalances", [])
          .send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, true)
          .keepPending(PreviewYieldAction)
          .loaded("opportunity", slower)
          .resolve(PreviewYieldAction, previewed);
        if (variant === "zerion") {
          assert.strictEqual(s.model.confirmation._tag, "Changed");
        } else {
          s.emitted(
            ReviewEvents.Confirmed({
              action,
              previewedAt,
              preparation: null,
              subject: { ...subject, yieldDto: slower, prices },
            })
          );
        }
      })
  );

  it.effect(
    "asks again when the gas balance fell short while it prepared again",
    () =>
      Effect.gen(function* () {
        const s = yield* reviewOf(stake);
        const gasOf = (amount: string) => [
          {
            token: stake.token,
            amount: exactDecimal(amount),
            availableYields: [],
          },
        ];
        s.send(ReviewMessage.AllowedPreview()).resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action,
          previewedAt,
        });
        s.loaded("gasBalances", gasOf("10"))
          .send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, true)
          .keepPending(PreviewYieldAction)
          .loaded("gasBalances", gasOf("0"))
          .resolve(PreviewYieldAction, {
            _tag: "Previewed",
            action,
            previewedAt,
          });
        assert.strictEqual(s.model.confirmation._tag, "Changed");
      })
  );

  it.effect("a failed advisory gas check does not block handoff", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(stake);
      s.send(ReviewMessage.AllowedPreview()).resolve(PreviewYieldAction, {
        _tag: "Previewed",
        action,
        previewedAt,
      });
      s.loadFailed("gasBalances", unreachable("gas-balance-check"));
      s.send(ReviewMessage.PressedConfirm());
      s.resolve(CheckPreviewExpiry, false);
      s.emitted(
        ReviewEvents.Confirmed({
          action,
          previewedAt,
          preparation: null,
          subject: { ...subject, prices },
        })
      );
    })
  );

  it.effect("does not preview while KYC blocks the entry", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(kycYield);
      s.loaded("kycStatus", { kycStatus: "pending" });

      assert.notInclude(s.subscriptions, previewSubscription);
      s.send(ReviewMessage.AllowedPreview()).expectNone();
      s.send(ReviewMessage.PressedConfirm()).expectNone();
    })
  );

  it.effect("previews only once an approved KYC status settles", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(kycYield);
      s.loaded("kycStatus", { kycStatus: "approved" }, { waiting: true });
      assert.notInclude(s.subscriptions, previewSubscription);
      s.send(ReviewMessage.AllowedPreview()).expectNone();

      s.loaded("kycStatus", { kycStatus: "approved" });

      assert.include(s.subscriptions, previewSubscription);
    })
  );

  it.effect("previews a pending action without waiting for KYC", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ReviewPage, {
        flow: claimFlow(),
        ...unblocked,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .loaded("opportunity", kycYield)
        .loaded("providers", new Map())
        .loaded("prices", prices);

      assert.include(s.subscriptions, previewSubscription);
      s.send(ReviewMessage.AllowedPreview()).expectExact(PreviewYieldAction);
      s.resolve(PreviewYieldAction, { _tag: "Previewed", action, previewedAt });
      s.loaded("gasBalances", []);
    })
  );

  it.effect(
    "retries a failed request only from Try again, which can never confirm",
    () =>
      Effect.gen(function* () {
        const s = yield* reviewOf(stake);

        s.send(ReviewMessage.AllowedPreview());
        s.resolve(PreviewYieldAction, { _tag: "Failed", failure: "Request" });
        s.send(ReviewMessage.PressedConfirm()).expectNone();
        const retry = ReviewMessage.PressedRetry({ target: "preview" });
        s.send(retry).expectExact(PreviewYieldAction);
        assert.strictEqual(s.model.preview._tag, "Loading");
        s.resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action,
          previewedAt,
        });
        s.loaded("gasBalances", []);
        s.send(retry).expectNone();
        s.loaded("opportunity", stake, { waiting: true });
        s.send(ReviewMessage.PressedConfirm()).expectNone();
      })
  );

  it.effect(
    "reports an exit's confirmation as an unstake, with its amount",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(ReviewPage, {
          flow: exitFlow("1.5"),
          ...unblocked,
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .loaded("opportunity", stake)
          .loaded("providers", new Map())
          .loaded("prices", prices);

        s.send(ReviewMessage.AllowedPreview()).resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action,
          previewedAt,
        });
        s.loaded("gasBalances", []);

        s.send(ReviewMessage.PressedConfirm());
        s.resolve(CheckPreviewExpiry, false).expectExact(
          TrackEvent.make({
            detail: {
              event: "Unstake clicked",
              properties: { yieldId: stake.id, amount: "1.5" },
            },
          })
        );
        s.emitted(
          ReviewEvents.Confirmed({
            action,
            previewedAt,
            preparation: null,
            subject: { ...subject, prices },
          })
        ).resolve(TrackEvent, Component.noop);
      })
  );
});

describe("the validators that run the action", () => {
  const figment = ValidatorAddress.make("figment-address");
  const everstake = ValidatorAddress.make("everstake-address");
  const listed = (
    address: ValidatorAddress,
    name: string,
    subnetId?: number
  ): EarnValidator =>
    Schema.decodeSync(EarnValidator)({
      ...yieldApiValidatorFixture({ address, name }),
      ...(subnetId === undefined ? {} : { subnet: { id: subnetId } }),
    });

  const staking = (subnetId?: number): YieldFlowIntake => {
    const intake = enterIntake();
    return {
      _tag: "Enter",
      intake: {
        ...intake,
        request: {
          ...intake.request,
          arguments: {
            amount: "1",
            validatorAddress: figment,
            ...(subnetId === undefined ? {} : { subnetId }),
          },
        },
      },
    };
  };
  const exiting = (): YieldFlowIntake => {
    const flow = exitFlow();
    return {
      ...flow,
      intake: { ...flow.intake, validatorAddresses: [figment] },
    };
  };
  const redelegating = (): YieldFlowIntake => {
    const flow = claimFlow();
    return {
      ...flow,
      intake: {
        ...flow.intake,
        request: {
          ...flow.intake.request,
          action: "RESTAKE",
          arguments: { validatorAddress: everstake },
        },
        validatorAddresses: [figment],
        redelegatesTo: [everstake],
      },
    };
  };

  /** `flow`'s Review, previewed, its validators at `addresses` still read. */
  const previewedReview = (
    flow: YieldFlowIntake,
    addresses: ReadonlyArray<ValidatorAddress> = [figment]
  ) =>
    Effect.gen(function* () {
      const [lookup] = validatorsAtAddressesArgs({
        addresses,
        status: null,
        yieldId: stake.id,
      });
      const s = yield* Story.make(ReviewPage, { flow, ...unblocked });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .loaded("opportunity", stake)
        .loaded("providers", new Map())
        .loaded("prices", prices)
        .keepPending("validators");
      if (flow._tag === "Enter") s.loaded("campaigns", []);
      s.send(ReviewMessage.AllowedPreview()).resolve(PreviewYieldAction, {
        _tag: "Previewed",
        action,
        previewedAt,
      });
      s.loaded("gasBalances", []);
      return { s, lookup: lookup! };
    });
  const confirmedWith = (validators: ReadonlyArray<EarnValidator>) =>
    ReviewEvents.Confirmed({
      action,
      previewedAt,
      preparation: null,
      subject: { ...subject, validators, prices },
    });

  it.effect(
    "waits for their first read, then names one the directory doesn't list by its address",
    () =>
      Effect.gen(function* () {
        const { s, lookup } = yield* previewedReview(staking());
        s.send(ReviewMessage.PressedConfirm()).expectNone();

        s.loaded("validators", lookup, [])
          .send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, false)
          .emitted(confirmedWith([addressOnlyValidator(figment)]));
      })
  );

  it.effect("goes on by address when they can't be read", () =>
    Effect.gen(function* () {
      const { s, lookup } = yield* previewedReview(staking());
      s.loadFailed("validators", lookup, unreachable("validators"))
        .send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, false)
        .emitted(confirmedWith([addressOnlyValidator(figment)]));
    })
  );

  it.effect("names a validator in the subnet staked in, not its others", () =>
    Effect.gen(function* () {
      const { s, lookup } = yield* previewedReview(staking(64));
      const [first, chosen] = [1, 64].map((id) => listed(figment, "Tao", id));
      s.loaded("validators", lookup, [first!, chosen!])
        .send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, false)
        .emitted(confirmedWith([chosen!]));
    })
  );

  it.effect("names the ones an exit leaves when its command names none", () =>
    Effect.gen(function* () {
      const { s, lookup } = yield* previewedReview(exiting());
      const validator = listed(figment, "Figment");
      s.loaded("validators", lookup, [validator])
        .send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, false)
        .emitted(confirmedWith([validator]))
        .resolve(TrackEvent, Component.noop);
    })
  );

  it.effect.each([
    ["a revote", "REVOTE", [figment]],
    ["a vote of a stake without votes", "VOTE_LOCKED", []],
  ] as const)(
    "names the ones %s chooses, not those its balance has",
    ([, type, validatorAddresses]) =>
      Effect.gen(function* () {
        const claim = claimFlow();
        const { s, lookup } = yield* previewedReview(
          {
            ...claim,
            intake: {
              ...claim.intake,
              request: {
                ...claim.intake.request,
                action: type,
                arguments: { validatorAddresses: [everstake] },
              },
              validatorAddresses,
            },
          },
          [everstake]
        );
        const chosen = listed(everstake, "Everstake");
        s.loaded("validators", lookup, [chosen])
          .send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, false)
          .emitted(confirmedWith([chosen]));
      })
  );

  it.effect("names the one a Redelegation leaves, not the one it joins", () =>
    Effect.gen(function* () {
      const { s, lookup } = yield* previewedReview(redelegating(), [
        figment,
        everstake,
      ]);
      const leaves = listed(figment, "Figment");
      s.loaded("validators", lookup, [listed(everstake, "Everstake"), leaves])
        .send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, false)
        .emitted(confirmedWith([leaves]));
    })
  );
});

describe("confidential vault Review", () => {
  /** A deposit of USDC into the vault, with its yield and reads loaded. */
  const depositReview = Effect.gen(function* () {
    const s = yield* Story.make(ReviewPage, {
      flow: vaultEnterFlow("underlying"),
      ...unblocked,
    });
    s.shared(WidgetInstanceKey, yield* instanceShare())
      .loaded("opportunity", vault)
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("prices", prices);
    return s;
  });

  it.effect("prepares the action and prices its approve and wrap at once", () =>
    Effect.gen(function* () {
      const s = yield* depositReview;

      s.send(ReviewMessage.AllowedPreview()).expectExact(
        PreviewYieldAction,
        PlanReviewConversion
      );
      assert.deepStrictEqual(s.model.conversion, { _tag: "Loading" });
      s.resolve(PreviewYieldAction, {
        _tag: "Previewed",
        action: vaultAction,
        previewedAt,
      });
      s.keepPending(PlanReviewConversion).send(ReviewMessage.PressedConfirm());
      s.resolve(PlanReviewConversion, {
        pending: ["APPROVAL", "WRAP"],
        gas: "0.002",
      });
      assert.deepStrictEqual(s.model.conversion, {
        _tag: "Planned",
        pending: ["APPROVAL", "WRAP"],
        gas: "0.002",
      });
      s.loaded("gasBalances", []);
    })
  );

  it.effect("keeps an exit's amount out of its tracking", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ReviewPage, {
        flow: vaultExitFlow(),
        ...unblocked,
      });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .loaded("opportunity", vault)
        .loaded("providers", new Map())
        .loaded("prices", prices);
      s.send(ReviewMessage.AllowedPreview())
        .resolve(PreviewYieldAction, {
          _tag: "Previewed",
          action: vaultAction,
          previewedAt,
        })
        .resolve(PlanReviewConversion, { pending: [], gas: "0" });
      s.loaded("gasBalances", []);

      s.send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, false)
        .expectExact(
          TrackEvent.make({
            detail: {
              event: "Unstake clicked",
              properties: { yieldId: vault.id },
            },
          })
        );
      s.emitted(
        ReviewEvents.Confirmed({
          action: vaultAction,
          previewedAt,
          preparation: confidentialPreparationOf(vaultExitFlow(), vault),
          subject: { ...subject, yieldDto: vault, prices },
        })
      ).resolve(TrackEvent, Component.noop);
    })
  );

  it.effect("hands Steps an action it could not prepare", () =>
    Effect.gen(function* () {
      const s = yield* depositReview;

      s.send(ReviewMessage.AllowedPreview());
      s.resolve(PreviewYieldAction, { _tag: "Failed", failure: "Request" });
      s.keepPending(PlanReviewConversion).send(ReviewMessage.PressedConfirm());
      s.resolve(PlanReviewConversion, { pending: [], gas: null });
      s.send(ReviewMessage.PressedConfirm());

      s.emitted(
        ReviewEvents.Confirmed({
          action: null,
          previewedAt: null,
          preparation: confidentialPreparationOf(
            vaultEnterFlow("underlying"),
            vault
          ),
          subject: { ...subject, yieldDto: vault, prices },
        })
      );
    })
  );

  /** The deposit's Review with its action prepared and its conversion priced. */
  const preparedReview = Effect.gen(function* () {
    const s = yield* depositReview;
    s.send(ReviewMessage.AllowedPreview())
      .resolve(PreviewYieldAction, {
        _tag: "Previewed",
        action: vaultAction,
        previewedAt,
      })
      .resolve(PlanReviewConversion, { pending: ["WRAP"], gas: "0.002" });
    return s.loaded("gasBalances", []);
  });
  const preparation = confidentialPreparationOf(
    vaultEnterFlow("underlying"),
    vault
  );
  const vaultSubject = { ...subject, yieldDto: vault, prices };

  it.effect("prepares an expired action again from its preparation", () =>
    Effect.gen(function* () {
      const s = yield* preparedReview;
      s.send(ReviewMessage.PressedConfirm())
        .resolve(CheckPreviewExpiry, true)
        .expectExact(PreviewYieldAction, PlanReviewConversion);
      assert.deepNestedInclude(s.pending[0]?.command.args, {
        confidential: preparation,
      });

      const fresh = { ...vaultAction, id: ActionId.make("fresh") };
      s.resolve(PreviewYieldAction, {
        _tag: "Previewed",
        action: fresh,
        previewedAt,
      });
      s.resolve(PlanReviewConversion, { pending: ["WRAP"], gas: "0.002" });
      s.emitted(
        ReviewEvents.Confirmed({
          action: fresh,
          previewedAt,
          preparation,
          subject: vaultSubject,
        })
      );
    })
  );

  it.effect.each(["preview", "plan"] as const)(
    "asks again when the wallet must approve again, whatever answers first (%s)",
    (first) =>
      Effect.gen(function* () {
        const s = yield* preparedReview;
        const fresh = { ...vaultAction, id: ActionId.make("fresh") };
        const conversion = {
          pending: ["RESET_APPROVAL", "APPROVAL", "WRAP"],
          gas: "0.002",
        } as const;
        const preview = {
          _tag: "Previewed",
          action: fresh,
          previewedAt,
        } as const;
        s.send(ReviewMessage.PressedConfirm()).resolve(
          CheckPreviewExpiry,
          true
        );
        if (first === "preview") {
          s.resolve(PreviewYieldAction, preview).resolve(
            PlanReviewConversion,
            conversion
          );
        } else {
          s.resolve(PlanReviewConversion, conversion).resolve(
            PreviewYieldAction,
            preview
          );
        }
        assert.strictEqual(s.model.confirmation._tag, "Changed");
        assert.deepStrictEqual(s.model.conversion, {
          _tag: "Planned",
          ...conversion,
        });

        s.send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, false)
          .emitted(
            ReviewEvents.Confirmed({
              action: fresh,
              previewedAt,
              preparation,
              subject: vaultSubject,
            })
          );
      })
  );

  it.effect(
    "asks again before Steps prepares an expired action Review couldn't",
    () =>
      Effect.gen(function* () {
        const s = yield* preparedReview;
        s.send(ReviewMessage.PressedConfirm())
          .resolve(CheckPreviewExpiry, true)
          .resolve(PreviewYieldAction, { _tag: "Failed", failure: "Request" })
          .resolve(PlanReviewConversion, { pending: ["WRAP"], gas: "0.002" });
        // Its gas is no longer known, which Review now shows.
        assert.strictEqual(s.model.confirmation._tag, "Changed");

        s.send(ReviewMessage.PressedConfirm());
        s.emitted(
          ReviewEvents.Confirmed({
            action: null,
            previewedAt: null,
            preparation,
            subject: vaultSubject,
          })
        );
      })
  );
});
