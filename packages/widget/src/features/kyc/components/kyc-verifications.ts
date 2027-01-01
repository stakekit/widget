import { Effect, Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, type Query, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

import { mapKycStatusToGate } from "../../../domain/earn/kyc.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../domain/identity/identifiers.ts";
import { YieldKycStatus } from "../../../queries/yield-insights/yield-insights.ts";

/** The wallet and yield one identity verification is for. */
const KycVerification = Schema.Struct({
  address: WalletAddress,
  yieldId: YieldId,
});
type KycVerification = typeof KycVerification.Type;

export const isSameVerification =
  (one: KycVerification) => (other: KycVerification) =>
    one.address === other.address && one.yieldId === other.yieldId;

/** Reads the KYC status of each verification's wallet and yield again. */
export class CheckKycStatus extends Command.Service<CheckKycStatus>()(
  "@stakekit/widget/features/kyc/CheckKycStatus",
  { args: { verifications: Schema.Array(KycVerification) } }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      // The Widget Instance's query cache, where the entry refreshes.
      const cache = yield* Effect.context<Query.Cache>();
      return ({ verifications }) =>
        Effect.forEach(
          verifications,
          (args) => YieldKycStatus.invalidate(args),
          {
            discard: true,
          }
        ).pipe(Effect.provide(cache));
    })
  );
}

export const KycVerificationsMessage = UiSchema.TaggedEnum({
  OpenedVerification: { verification: KycVerification },
  PassedVerifications: { verifications: Schema.Array(KycVerification) },
  ChangedVisibility: { visible: Schema.Boolean },
});

/**
 * The identity verifications the user opened in this Widget Instance and has
 * not passed yet, above the pages that show them. Verification that ends
 * elsewhere, in another tab or from an email, reports nothing back, so each
 * return to the tab reads their status again, however fresh, except under a
 * verification dialog that is still open (what a notice reports).
 */
export const KycVerifications = Component.define({
  name: "KycVerifications",
  model: Schema.Struct({
    opened: Schema.Array(KycVerification),
    /** The user left the tab after opening a verification. */
    away: Schema.Boolean,
  }),
  message: KycVerificationsMessage,
  shares: {
    value: ({ model }) => model.opened,
    schema: Schema.Array(KycVerification),
    receives: ["OpenedVerification"],
    collects: { schema: Schema.NullOr(KycVerification) },
  },
  queries: {
    statuses: {
      queryMany: YieldKycStatus,
      args: ({ model }) => model.opened,
      onChange: (statuses) => {
        const verifications = statuses
          .filter(
            ({ result }) =>
              mapKycStatusToGate({
                status: Option.getOrNull(AsyncResult.value(result)),
              }).state === "pass"
          )
          .map(({ args }) => args);
        return verifications.length === 0
          ? undefined
          : KycVerificationsMessage.PassedVerifications({ verifications });
      },
    },
  },
}).make({
  init: () => ({ opened: [], away: false }),
  update: {
    OpenedVerification: ($, { verification }) =>
      $.model.opened.some(isSameVerification(verification))
        ? $.model
        : $.evolve({ opened: [...$.model.opened, verification] }),
    PassedVerifications: ($, { verifications }) =>
      $.evolve({
        opened: $.model.opened.filter(
          (opened) => !verifications.some(isSameVerification(opened))
        ),
      }),
    ChangedVisibility: ($, { visible }) => {
      const changed = $.evolve({ away: !visible });
      if (!visible || !$.model.away) return changed;
      const showing = $.collected.filter((dialog) => dialog !== null);
      return changed.run(
        CheckKycStatus.make({
          verifications: $.model.opened.filter(
            (opened) => !showing.some(isSameVerification(opened))
          ),
        }).pipe(Command.asNoop)
      );
    },
  },
  subscriptions: ({ model }) => [
    model.opened.length > 0 &&
      HtmlSubscription.onVisibility((visible) =>
        KycVerificationsMessage.ChangedVisibility({ visible })
      ),
  ],
});
