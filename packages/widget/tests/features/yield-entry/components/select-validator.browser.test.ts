import { describe, expect, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { Case } from "effect/ui/testing";
import { userEvent } from "vitest/browser";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import { SelectValidator } from "../../../../src/features/validator-selection/views.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { stubClipboard } from "../../../support/clipboard.ts";
import { mountOverlayCase, step } from "../../../support/overlay-stage.ts";
import { eligibleValidators } from "../../../support/validators.ts";

const translator = standaloneTranslator();
const selectedStake: EarnYieldWithProvider = yieldApiYieldFixture();

const validator = yieldApiValidatorFixture;

type Sheet = Readonly<{
  validators: ReadonlyArray<typeof EarnValidator.Encoded>;
  search?: string;
  loading?: boolean;
  hasMore?: boolean;
  multiSelect?: boolean;
}>;

/**
 * The open validator sheet as the Earn page draws it, its search kept by
 * the caller; every message it sends is listed under it, in order.
 */
const mountSheet = ({
  validators,
  search = "",
  loading = false,
  hasMore = false,
  multiSelect = false,
}: Sheet) => {
  const Stage = Html.component({
    name: "SelectValidatorStage",
    model: Schema.Struct({
      search: Schema.String,
      received: Schema.Array(Schema.String),
    }),
    message: Schema.String,
  }).make({
    init: () => ({ search, received: [] }),
    update: ($, message) => ({
      search: message.startsWith("search:")
        ? message.slice("search:".length)
        : $.model.search,
      received: [...$.model.received, message],
    }),
    view: (h, model) =>
      h.div.children(
        SelectValidator(h, {
          open: true,
          onClose: "close",
          loading,
          selectedValidators: [],
          onSelect: (key) => `select:${key}`,
          viewMore: false,
          onViewMore: "view-more",
          onLoadMore: "load-more",
          hasMore,
          validators: eligibleValidators(validators),
          multiSelect,
          selectedStake,
          search: {
            value: model.search,
            onChange: (value) => `search:${value}`,
          },
          translator,
        }),
        h.output
          .attr("data-testid", "received")
          .children(model.received.join(","))
      ),
  });
  return mountOverlayCase(Case.make(Stage, { open: {} }).open);
};

const container = '[data-testid="select-modal__container"]';

/** The open sheet, once it shows. */
const sheetOf = (shadow: ShadowRoot) =>
  Effect.gen(function* () {
    yield* step(() =>
      expect.poll(() => shadow.querySelector(container)).not.toBeNull()
    );
    const sheet = shadow.querySelector<HTMLElement>(container);
    if (sheet === null) throw new Error("No sheet");
    return sheet;
  });

const received = (shadow: ShadowRoot) =>
  shadow.querySelector('[data-testid="received"]')?.textContent ?? "";

describe("SelectValidator", () => {
  it.live("keeps the search when it finds no validator", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({
        validators: [],
        search: "missing validator",
      });
      const sheet = yield* sheetOf(shadow);

      const field = sheet.querySelector<HTMLInputElement>(
        '[data-testid="select-modal__search-input"]'
      );
      expect(field?.value).toBe("missing validator");
      yield* step(() =>
        expect.poll(() => sheet.textContent).toContain("No validators found")
      );
    })
  );

  it.live("offers its search while the first validators load", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({ validators: [], loading: true });
      const sheet = yield* sheetOf(shadow);

      expect(
        sheet.querySelector('[data-testid="select-modal__search-input"]')
      ).not.toBeNull();
      expect(sheet.textContent).not.toContain("No validators available");
    })
  );

  it.live("says so when the yield has no validators", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({ validators: [] });
      const sheet = yield* sheetOf(shadow);

      yield* step(() =>
        expect
          .poll(() => sheet.textContent)
          .toContain("No validators available")
      );
    })
  );

  it.live("shows View all for several validators while more pages exist", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({
        multiSelect: true,
        hasMore: true,
        validators: Array.from({ length: 4 }, (_, index) =>
          validator({
            address: `validator-${index}`,
            name: `Validator ${index}`,
            preferred: true,
          })
        ),
      });
      const sheet = yield* sheetOf(shadow);

      yield* step(() =>
        expect.poll(() => sheet.textContent).toContain("View all")
      );
      const viewAll = [...sheet.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "View all"
      );
      if (viewAll === undefined) throw new Error("No View all");
      yield* step(() => userEvent.click(viewAll));
      yield* step(() => expect.poll(() => received(shadow)).toBe("view-more"));
    })
  );

  it.live("offers one control per validator when choosing several", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({
        multiSelect: true,
        validators: [
          validator({
            address: "validator-0",
            name: "Validator 0",
            preferred: true,
          }),
        ],
      });
      const sheet = yield* sheetOf(shadow);

      yield* step(() =>
        expect.poll(() => sheet.textContent).toContain("Validator 0")
      );
      expect(sheet.querySelectorAll("button button")).toHaveLength(0);
      expect(
        sheet.querySelectorAll('[role="option"] button, button [role="option"]')
      ).toHaveLength(0);
    })
  );

  it.live("loads the next page of a search at the list's end", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({
        validators: [validator({})],
        search: "validator",
        hasMore: true,
      });
      const sheet = yield* sheetOf(shadow);

      yield* step(() =>
        expect.poll(() => sheet.textContent).toContain("StakeKit Validator")
      );
      yield* step(() => expect.poll(() => received(shadow)).toBe("load-more"));
    })
  );

  it.live(
    "copies a validator's address from beside it without choosing it, and a press chooses it",
    () =>
      Effect.gen(function* () {
        const writeText = yield* stubClipboard;
        const address = "cosmosvaloper1copyaddress0000000000000000000000";
        const { shadow } = yield* mountSheet({
          validators: [
            validator({
              address: "cosmosvaloper1otheraddress000000000000000000000",
              name: "Other Validator",
            }),
            validator({ address, name: "Copy Validator" }),
          ],
        });
        const sheet = yield* sheetOf(shadow);

        yield* step(() =>
          expect.poll(() => sheet.textContent).toContain("Copy Validator")
        );
        const option = [
          ...sheet.querySelectorAll<HTMLElement>('[role="option"]'),
        ].find((candidate) =>
          candidate.textContent?.includes("Copy Validator")
        );
        if (option === undefined) throw new Error("No validator option");
        expect(option.textContent).toContain("Address");
        // Its copy button draws over the option from outside the listbox,
        // which holds options only.
        expect(option.querySelector("button")).toBeNull();
        const copy = sheet.querySelector<HTMLElement>(
          `[data-row-key="${option.dataset["key"]}"] button`
        );
        if (copy === null) throw new Error("No copy button");
        expect(copy.getAttribute("aria-label")).toBe("Copy Address");

        yield* step(() => userEvent.click(copy));
        yield* step(() =>
          expect.poll(() => writeText.mock.calls).toEqual([[address]])
        );
        expect(received(shadow)).toBe("");

        yield* step(() => userEvent.click(option));
        const chosen = Schema.decodeSync(EarnValidator)(
          yieldApiValidatorFixture({ address })
        ).key;
        yield* step(() =>
          expect.poll(() => received(shadow)).toBe(`select:${chosen}`)
        );
      })
  );

  it.live("shows that validators load while a search replaces them", () =>
    Effect.gen(function* () {
      const { shadow } = yield* mountSheet({
        validators: [validator({})],
        search: "stake",
        loading: true,
      });
      const sheet = yield* sheetOf(shadow);

      yield* step(() =>
        expect.poll(() => sheet.textContent).toContain("StakeKit Validator")
      );
      yield* step(() =>
        expect
          .poll(() =>
            sheet.querySelector(
              '[role="status"][aria-label="Loading validators"]'
            )
          )
          .not.toBeNull()
      );
      expect(sheet.textContent).toContain("StakeKit Validator");
    })
  );
});
