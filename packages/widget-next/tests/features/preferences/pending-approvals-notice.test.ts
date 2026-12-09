import { describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { PendingApprovalsNotice } from "../../../src/features/preferences/views.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";

const translator = standaloneTranslator();

const StepsNotice = Html.component({
  name: "StepsNotice",
  props: Schema.Struct({ showsPendingApprovalsNotice: Schema.Boolean }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div.children(
      PendingApprovalsNotice(h, { translator, hostProfile: h.props })
    ),
});

const title = Locator.text("Pending approvals");

describe("PendingApprovalsNotice", () => {
  it.effect("warns a host whose wallets wait for approvals", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StepsNotice, {
        showsPendingApprovalsNotice: true,
      });
      s.expect(title).toExist();
      s.expect(
        Locator.text(
          "Please open your wallet to review and securely sign the transaction"
        )
      ).toExist();
    })
  );

  it.effect("shows nothing for other hosts", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StepsNotice, {
        showsPendingApprovalsNotice: false,
      });
      s.expect(title).toBeAbsent();
    })
  );
});
