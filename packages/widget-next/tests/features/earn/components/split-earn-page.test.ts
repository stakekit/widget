import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";

import { EarnValidator } from "#legacy/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "#legacy/domain/earn/yield-schema.ts";

import {
  EarnPageEvents,
  EarnPageNoDeps as Page,
} from "../../../../src/features/earn/components/earn-page.ts";
import type { EarnEntryIntent } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { EarnEntryKey } from "../../../../src/features/earn/views.ts";
import { MountAnimationKey } from "../../../../src/features/mount-animation/index.ts";
import { TrackEvent } from "../../../../src/features/tracking/views.ts";
import { WalletKey } from "../../../../src/features/wallet/views.ts";
import { WidgetInstanceKey } from "../../../../src/features/widget-instance/index.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { instanceShare } from "../../../support/instance-share.ts";
import { walletShare } from "../../../support/wallet.ts";

/** The Dashboard Layout's arrangement: the form beside the details. */
const split = { arrangement: "split", category: null } as const;

type EnterField = Readonly<{
  name: "validatorAddresses" | "providerId";
  required: boolean;
  isArray?: boolean;
  options?: ReadonlyArray<string>;
}>;

/** An ETH yield whose enter action takes `field`. */
const yieldEntering = (id: string, field: EnterField) =>
  yieldApiYieldFixture({
    id,
    rewardRate: { components: [], rateType: "APY", total: 0.04 },
    mechanics: {
      ...yieldApiYieldDtoFixture().mechanics,
      requiresValidatorSelection: field.name === "validatorAddresses",
      arguments: {
        enter: {
          fields: [{ type: "string", label: field.name, ...field }],
        },
        exit: { fields: [] },
      },
    },
  });

const validator = (address: string, name: string) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, name, preferred: true })
  );

/** The split page with `selected` the only yield, nothing connected. */
const scene = (selected: EarnYieldWithProvider) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(Page, split);
    return s
      .shared(WidgetInstanceKey, yield* instanceShare())
      .shared(WalletKey, walletShare())
      .shared(EarnEntryKey, null)
      .shared(MountAnimationKey, { finished: true, revealReady: true })
      .loaded("providers", new Map())
      .loaded("campaigns", [])
      .loaded("tokenCatalog", [
        { token: selected.token, availableYields: [selected.id] },
      ])
      .emitted(EarnPageEvents.TokensReady())
      .loaded("tokenYields", { items: [selected], missingYieldIds: [] })
      .keepPending("entryPrices");
  });

/** The intent the page last sent its entry owner. */
const sentIntent = (s: {
  readonly current: { readonly sent: ReadonlyArray<Component.Send> };
  sent: (provider: typeof EarnEntryKey, message: never) => unknown;
}): EarnEntryIntent => {
  const send = s.current.sent.at(-1);
  if (send === undefined) throw new Error("The page sent nothing");
  const { intent } = send.message as { readonly intent: EarnEntryIntent };
  s.sent(EarnEntryKey, send.message as never);
  return intent;
};

const openSheet = HtmlLocator.role("dialog");
/** The open sheet's search; the closed sheets keep theirs out of reach. */
const searchInput = HtmlLocator.role("combobox", {
  name: "Search for validators by address or name",
});

describe("Split Earn page validator sheet", () => {
  it.effect(
    "opens from the chosen validators' card and keeps a search that finds none",
    () =>
      Effect.gen(function* () {
        const s = yield* scene(
          yieldEntering("ethereum-eth-validators", {
            name: "validatorAddresses",
            required: true,
            isArray: true,
          })
        );
        s.loaded("preferredValidators", [
          validator("0xa", "Kiln"),
          validator("0xb", "P2P"),
        ])
          .loaded("directoryValidators", [{ items: [], next: null }])
          .expect(Locator.text("Kiln", { exact: true }))
          .toExist()
          .click(HtmlLocator.role("button", { name: "Manage validators" }))
          .resolve(TrackEvent, Component.noop)
          .type(searchInput, "missing validator")
          .loaded("searchedValidators", [{ items: [], next: null }])
          .expect(searchInput)
          .toHaveValue("missing validator")
          .expect(Locator.text("No validators found"))
          .toExist();
      })
  );
});

describe("Split Earn page provider options", () => {
  const options = yieldEntering("ethereum-eth-provider-options", {
    name: "providerId",
    required: true,
    options: ["P2P", "OTHER"],
  });

  it.effect("chooses among the advertised provider options", () =>
    Effect.gen(function* () {
      const s = yield* scene(options);
      s.expect(Locator.text("P2P", { exact: true }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Change" }))
        .click(Locator.testId("select-provider-option-OTHER"))
        .expect(openSheet)
        .toBeAbsent();
      assert.strictEqual(sentIntent(s).selectedProviderOption, "OTHER");
    })
  );

  it.effect("offers no change for a single provider option", () =>
    Effect.gen(function* () {
      const s = yield* scene(
        yieldEntering("ethereum-eth-provider-option", {
          name: "providerId",
          required: true,
          options: ["P2P"],
        })
      );
      s.expect(Locator.text("P2P", { exact: true }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Change" }))
        .toBeAbsent();
    })
  );
});
