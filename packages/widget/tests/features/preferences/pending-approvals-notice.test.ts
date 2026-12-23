import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { PendingApprovalsNotice } from "../../../src/features/preferences/views.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { decliningHostWallet, genericHost } from "../../support/host-wallet.ts";

const translator = standaloneTranslator();

const StepsNotice = Html.component({
  name: "StepsNotice",
  props: Schema.Struct({
    showsPendingApprovalsNotice: Schema.Boolean,
    acceptsExternalRequest: Schema.Boolean,
    /** The host wallet implements `getTransactionStatus`. */
    tracksRequests: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.children(
      PendingApprovalsNotice(h, {
        translator,
        acceptsExternalRequest: h.props.acceptsExternalRequest,
        configuration: {
          hostProfile: h.props,
          externalProviders: h.props.tracksRequests
            ? genericHost({
                ...decliningHostWallet,
                getTransactionStatus: async () => ({ status: "pending" }),
              })
            : undefined,
        },
      })
    ),
});

const title = Locator.text("Pending approvals");
const requestsTitle = Locator.text("Approvals happen in your wallet");

describe("PendingApprovalsNotice", () => {
  it.effect("warns a host whose wallets wait for approvals", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StepsNotice, {
        showsPendingApprovalsNotice: true,
        tracksRequests: false,
        acceptsExternalRequest: true,
      });
      s.expect(title).toExist();
      s.expect(
        Locator.text(
          "Please open your wallet to review and securely sign the transaction"
        )
      ).toExist();
    })
  );

  it.effect(
    "tells a wallet that tracks its requests they resume from Activity",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(StepsNotice, {
          showsPendingApprovalsNotice: true,
          tracksRequests: true,
          acceptsExternalRequest: true,
        });
        s.expect(title).toBeAbsent();
        s.expect(requestsTitle).toExist();
      })
  );

  it.effect(
    "keeps the legacy warning instead of promising Activity for an unsupported step",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(StepsNotice, {
          showsPendingApprovalsNotice: true,
          tracksRequests: true,
          acceptsExternalRequest: false,
        });
        s.expect(requestsTitle).toBeAbsent();
        s.expect(title).toExist();
      })
  );

  it.effect("shows nothing for other hosts", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StepsNotice, {
        showsPendingApprovalsNotice: false,
        tracksRequests: false,
        acceptsExternalRequest: true,
      });
      s.expect(title).toBeAbsent();
      s.expect(requestsTitle).toBeAbsent();
    })
  );
});
