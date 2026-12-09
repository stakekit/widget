import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import type { EarnYieldWithProvider } from "#legacy/domain/earn/yield-schema.ts";
import { Prices } from "#legacy/domain/finance/prices.ts";

import { WidgetInstanceKey } from "../../../src/features/widget-instance/index.ts";
import {
  PreviewYieldAction,
  ReviewEvents,
  ReviewMessage,
  ReviewPage,
} from "../../../src/features/yield-transaction-flow/components/review-page.ts";
import { instanceShare } from "../../support/instance-share.ts";
import {
  enterFlow,
  owner,
  previewedAction,
  stake,
  subject,
} from "./fixtures.ts";

const previewSubscription = 'preview:"allowed"';
const action = previewedAction();
const prices = new Prices(new Map());

const kycYield: EarnYieldWithProvider = {
  ...stake,
  mechanics: {
    ...stake.mechanics,
    requirements: { ...stake.mechanics.requirements, kycRequired: true },
  },
};

/** An entry's Review with its yield and the reads beside it loaded. */
const reviewOf = (yieldDto: EarnYieldWithProvider) =>
  Effect.gen(function* () {
    const s = yield* Story.make(ReviewPage, { flow: enterFlow(), owner });
    s.shared(WidgetInstanceKey, yield* instanceShare())
      .loaded("opportunity", yieldDto)
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("prices", prices);
    return s;
  });

describe("Yield Review", () => {
  it.effect("previews once the yield loads, and Confirm hands it off", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(stake);
      assert.include(s.subscriptions, previewSubscription);

      s.send(ReviewMessage.AllowedPreview()).expectExact(PreviewYieldAction);
      s.resolve(PreviewYieldAction, { _tag: "Previewed", action });
      assert.notInclude(s.subscriptions, previewSubscription);
      s.loaded("gasBalances", []);

      s.send(ReviewMessage.PressedConfirm());
      s.emitted(
        ReviewEvents.Confirmed({
          action,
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
      s.send(ReviewMessage.PressedConfirm()).expectNone();
    })
  );

  it.effect("previews once KYC is approved", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(kycYield);
      s.loaded("kycStatus", { kycStatus: "approved" });

      assert.include(s.subscriptions, previewSubscription);
    })
  );

  it.effect("previews again on Confirm after the request failed", () =>
    Effect.gen(function* () {
      const s = yield* reviewOf(stake);

      s.send(ReviewMessage.AllowedPreview());
      s.resolve(PreviewYieldAction, { _tag: "Failed", failure: "Request" });
      s.send(ReviewMessage.PressedConfirm()).expectExact(PreviewYieldAction);
      assert.strictEqual(s.model.preview._tag, "Loading");
      s.resolve(PreviewYieldAction, { _tag: "Previewed", action });
      s.loaded("gasBalances", []);
    })
  );
});
