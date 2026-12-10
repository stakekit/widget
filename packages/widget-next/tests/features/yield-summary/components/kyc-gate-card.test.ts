import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import type { KycGate } from "../../../../src/domain/earn/kyc.ts";
import { KycGateCard } from "../../../../src/features/yield-summary/components/kyc-gate-card.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";

const translator = standaloneTranslator();

const gates = {
  rejected: { state: "rejected", kycUrl: "https://issuer.example/verify" },
  unknown: { state: "unknown", retryable: true },
} as const satisfies Record<string, KycGate>;

const GateMessage = UiSchema.TaggedEnum({ Verify: {}, CheckStatus: {} });

const GateCard = Html.component({
  name: "GateCard",
  props: Schema.Struct({ gate: Schema.Literals(["rejected", "unknown"]) }),
  model: Schema.Null,
  message: GateMessage,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.children(
      KycGateCard(h, {
        gate: gates[h.props.gate],
        checking: false,
        providerName: "Superstate",
        onVerify: GateMessage.Verify(),
        onCheckStatus: GateMessage.CheckStatus(),
        translator,
      })
    ),
});

describe("KycGateCard", () => {
  it.effect("shows a rejected verification, with Verify to retry", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GateCard, { gate: "rejected" });
      s.expect(Locator.testId("kyc-gate-card-rejected")).toExist();
      s.expect(Locator.text("Verification not approved")).toExist();
      s.expect(Locator.testId("kyc-gate-verify")).toExist();
    })
  );

  it.effect("shows an unknown status, with Check status", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GateCard, { gate: "unknown" });
      s.expect(Locator.testId("kyc-gate-card-unknown")).toExist();
      s.expect(Locator.text("Verification status unavailable")).toExist();
      s.expect(Locator.testId("kyc-gate-check-status")).toExist();
    })
  );
});
