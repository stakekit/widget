import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import {
  WalletAddress,
  YieldId,
} from "../../../../src/domain/identity/identifiers.ts";
import {
  CheckKycStatus,
  KycVerifications,
  KycVerificationsMessage,
} from "../../../../src/features/kyc/components/kyc-verifications.ts";

const verification = (wallet: string) => ({
  address: WalletAddress.make(wallet),
  yieldId: YieldId.make("rwa-yield"),
});
const first = verification("first");
const second = verification("second");
const opened = (one: typeof first) =>
  KycVerificationsMessage.OpenedVerification({ verification: one });

it.effect(
  "remembers each wallet's verification until its status is approved",
  () =>
    Effect.gen(function* () {
      const s = yield* Story.make(KycVerifications, {});
      s.send(opened(first))
        .loaded("statuses", first, { kycStatus: "not_started" })
        .send(opened(second))
        .loaded("statuses", second, { kycStatus: "pending" });
      assert.deepStrictEqual(s.model.opened, [first, second]);

      s.send(KycVerificationsMessage.ChangedVisibility({ visible: false }))
        .send(KycVerificationsMessage.ChangedVisibility({ visible: true }))
        .expectExact(CheckKycStatus.make({ verifications: [first, second] }))
        .resolve(CheckKycStatus, Component.noop);

      s.loaded("statuses", first, { kycStatus: "approved" });
      assert.deepStrictEqual(s.model.opened, [second]);
    })
);
