import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import type { EarnYieldWithProvider } from "../../../src/domain/earn/yield-schema.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import { Prices } from "../../../src/domain/finance/prices.ts";
import { ActionId } from "../../../src/domain/identity/identifiers.ts";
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
import { confidentialPreparationOf } from "../../../src/features/yield-transaction-flow/model/review.ts";
import { makeDirectTransactionLedger } from "../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import { instanceShare } from "../../support/instance-share.ts";
import { unreachable } from "../../support/queries.ts";
import {
  claimFlow,
  enterFlow,
  exitFlow,
  owner,
  previewedAction,
  stake,
  subject,
  vault,
  vaultAction,
  vaultEnterFlow,
} from "./fixtures.ts";

const previewSubscription = 'preview:"allowed"';
const action = previewedAction();
const previewedAt = DateTime.makeUnsafe("2026-01-01T00:00:00Z");
const ledger = makeDirectTransactionLedger();
const prices = new Prices(new Map());

const kycYield: EarnYieldWithProvider = {
  ...stake,
  mechanics: {
    ...stake.mechanics,
    requirements: { ...stake.mechanics.requirements, kycRequired: true },
  },
};

/** An entry's Review with its yield and the reads beside it loaded. */
const reviewOf = (
  yieldDto: EarnYieldWithProvider,
  host: Parameters<typeof instanceShare>[0] = { apiKey: "key" }
) =>
  Effect.gen(function* () {
    const s = yield* Story.make(ReviewPage, {
      flow: enterFlow(),
      owner,
      ledger,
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
          owner,
          ledger,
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
        owner,
        ledger,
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
          owner,
          ledger,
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

describe("confidential vault Review", () => {
  /** A deposit of USDC into the vault, with its yield and reads loaded. */
  const depositReview = Effect.gen(function* () {
    const s = yield* Story.make(ReviewPage, {
      flow: vaultEnterFlow("underlying"),
      owner,
      ledger,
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
