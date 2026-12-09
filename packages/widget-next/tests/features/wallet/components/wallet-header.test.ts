import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";

import {
  DisconnectButton,
  DisconnectFromHeader,
} from "../../../../src/features/wallet/components/wallet-header.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";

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
});
