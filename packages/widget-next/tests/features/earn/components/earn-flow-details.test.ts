import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlScene } from "effect/ui/html/testing";

import { EarnFlowDetails } from "../../../../src/features/earn/components/dashboard/earn-flow-details.ts";
import { EarnDetails } from "../../../../src/features/earn/components/earn-details.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { enterIntake, stake } from "../../yield-transaction-flow/fixtures.ts";

type DetailsProps = Readonly<{
  props: Readonly<{
    yieldDto: Readonly<{ id: string }> | null;
    loading: boolean;
  }>;
}>;

const detailsOf = (s: { readonly get: (locator: never) => unknown }) =>
  s.get(childOf(EarnDetails, "details") as never) as DetailsProps;

describe("Dashboard Earn flow details", () => {
  it.effect(
    "describes the Yield the flow's intake names, read for itself",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(EarnFlowDetails, {
          intake: enterIntake(),
        });
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .keepPending("campaigns")
          .loaded("providers", new Map());
        // Until the intake's Yield loads, the details hold its place.
        assert.isTrue(detailsOf(s).props.loading);

        s.loaded("opportunity", stake);
        assert.strictEqual(detailsOf(s).props.yieldDto?.id, stake.id);
        assert.isFalse(detailsOf(s).props.loading);
      })
  );

  it.effect("describes nothing before an intake, as on a reload", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(EarnFlowDetails, { intake: null });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .keepPending("campaigns")
        .keepPending("providers");
      assert.isNull(detailsOf(s).props.yieldDto);
      assert.isFalse(detailsOf(s).props.loading);
    })
  );
});
