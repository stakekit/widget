import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator, Story } from "effect/ui/testing";

import {
  DisconnectButton,
  DisconnectFromHeader,
} from "../../../../src/features/wallet/components/wallet-header.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";

/** An Execution's work is under way, with no request open in the wallet. */
const guarded = {
  _tag: "ChangedLeaveGuarded",
  guarded: true,
  requestOpen: false,
} as const;

describe("DisconnectButton", () => {
  it.effect("disconnects the wallet", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DisconnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send({ _tag: "Pressed" })
        .expectExact(DisconnectFromHeader)
        .resolve(DisconnectFromHeader, Component.noop);
    })
  );

  it.effect("asks first while an Execution is leave-guarded, and stays", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DisconnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(guarded)
        .send({ _tag: "Pressed" })
        .expectNone();
      assert.isTrue(s.model.asking);

      s.send({ _tag: "CancelledLeave" }).expectNone();
      assert.isFalse(s.model.asking);
    })
  );

  it.effect("disconnects once the user chooses to leave", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DisconnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(guarded)
        .send({ _tag: "Pressed" })
        .send({ _tag: "ConfirmedLeave" })
        .expectExact(DisconnectFromHeader)
        .resolve(DisconnectFromHeader, Component.noop);
      assert.isFalse(s.model.asking);
    })
  );

  it.effect("drops the question once nothing is guarded any more", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(DisconnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .send(guarded)
        .send({ _tag: "Pressed" })
        .send({ ...guarded, guarded: false });
      assert.isFalse(s.model.asking);

      s.send({ _tag: "Pressed" })
        .expectExact(DisconnectFromHeader)
        .resolve(DisconnectFromHeader, Component.noop);
    })
  );

  it.effect("says the open request outlives the disconnect", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DisconnectButton, {});
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .given({ guarded: true, requestOpen: true, asking: true })
        .expect(Locator.testId("leave-confirmation"))
        .toHaveText(/still open in your wallet and can still be approved/);
    })
  );
});
