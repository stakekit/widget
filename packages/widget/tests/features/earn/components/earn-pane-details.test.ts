import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { HtmlScene } from "effect/ui/html/testing";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { ValidatorAddress } from "../../../../src/domain/identity/identifiers.ts";
import { EarnDetails } from "../../../../src/features/earn/components/earn-details.ts";
import { EarnPaneDetails } from "../../../../src/features/earn/components/earn-pane-details.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import { validatorsAtAddressesArgs } from "../../../../src/queries/validator-directory/validator-directory.ts";
import { yieldApiValidatorFixture } from "../../../fixtures/index.ts";
import { childOf } from "../../../support/child-locator.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { enterIntake, stake } from "../../yield-transaction-flow/fixtures.ts";

type DetailsProps = Readonly<{
  props: Readonly<{
    yieldDto: Readonly<{ id: string }> | null;
    selectedValidators: ReadonlyArray<EarnValidator>;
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
        const s = yield* HtmlScene.make(EarnPaneDetails, {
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

  it.effect(
    "describes the validator of the subnet the intake names, or else its address",
    () =>
      Effect.gen(function* () {
        const hotkey = ValidatorAddress.make("5Hot");
        const intake = enterIntake();
        const s = yield* HtmlScene.make(EarnPaneDetails, {
          intake: {
            ...intake,
            request: {
              ...intake.request,
              arguments: {
                amount: "1",
                validatorAddress: hotkey,
                subnetId: 64,
              },
            },
          },
        });
        const [lookup] = validatorsAtAddressesArgs({
          addresses: [hotkey],
          status: null,
          yieldId: stake.id,
        });
        const listed = [1, 64].map((id) =>
          Schema.decodeSync(EarnValidator)({
            ...yieldApiValidatorFixture({ address: hotkey }),
            subnet: { id },
          })
        );
        const described = () =>
          detailsOf(s).props.selectedValidators.map(({ key }) => key);
        s.shared(WidgetInstanceKey, yield* instanceShare())
          .keepPending("campaigns")
          .loaded("providers", new Map())
          .loaded("opportunity", stake)
          .loaded("validators", lookup!, listed);
        assert.deepStrictEqual(described(), ["5Hot:64"]);

        s.loaded("validators", lookup!, listed.slice(0, 1));
        assert.deepStrictEqual(described(), ["5Hot"]);
      })
  );

  it.effect("describes nothing before an intake, as on a reload", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(EarnPaneDetails, { intake: null });
      s.shared(WidgetInstanceKey, yield* instanceShare())
        .keepPending("campaigns")
        .keepPending("providers");
      assert.isNull(detailsOf(s).props.yieldDto);
      assert.isFalse(detailsOf(s).props.loading);
    })
  );
});
