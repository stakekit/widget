import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { CompactHeader } from "../../../src/features/widget-shell/pages.ts";
import { standaloneTranslator } from "../../../src/services/translation/widget-translation.ts";
import { Box, Text } from "../../../src/ui/index.ts";
import { byRole, byTestId, mountView } from "../../support/mount-view.ts";

const translator = standaloneTranslator();

/** A message the header never sends here: nothing is pressed. */
const back = {} as never;

const mountHeader = (
  options: Readonly<{ showBack: boolean; showDisconnect: boolean }>
) =>
  mountView((h) =>
    Box(h, { width: "full" }).children(
      CompactHeader(h, {
        translator,
        onBack: options.showBack ? back : undefined,
        wallet: [
          Text(h).attr("data-testid", "chain").children("Chain"),
          Text(h).attr("data-testid", "account").children("Account"),
        ],
        disconnect:
          options.showDisconnect &&
          Text(h).attr("data-testid", "disconnect").children("Disconnect"),
      })
    )
  );

describe("CompactHeader", () => {
  it.effect.each([false, true])(
    "puts the disconnect button on the wallet controls' row (back shown: %s)",
    (showBack) =>
      Effect.gen(function* () {
        const root = yield* mountHeader({ showBack, showDisconnect: true });
        if (showBack) byRole(root, "button", "Back");
        const button = byTestId(root, "disconnect").getBoundingClientRect();
        const pill = byTestId(root, "account").getBoundingClientRect();

        // One row: the button sits level with the pills, after them.
        expect(button.top).toBeLessThan(pill.bottom);
        expect(button.bottom).toBeGreaterThan(pill.top);
        expect(button.left).toBeGreaterThanOrEqual(pill.right);
      })
  );

  it.effect.each([true, false])(
    "centres the wallet controls in the frame (disconnect shown: %s)",
    (showDisconnect) =>
      Effect.gen(function* () {
        const root = yield* mountHeader({ showBack: false, showDisconnect });
        const chain = byTestId(root, "chain").getBoundingClientRect();
        const account = byTestId(root, "account").getBoundingClientRect();
        const row = byTestId(root, "header").getBoundingClientRect();

        expect(
          Math.abs(
            (chain.left + account.right) / 2 - (row.left + row.width / 2)
          )
        ).toBeLessThanOrEqual(1);
      })
  );
});
