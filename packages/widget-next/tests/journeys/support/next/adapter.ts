/**
 * The `journeys-next` adapter: creates `<yield-widget>` and sets its
 * properties through 04's `mountYieldWidget`.
 */
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import {
  mountYieldWidget,
} from "../../../support/mount-yield-widget.ts";
import type { WidgetAdapter } from "../adapter.ts";

export const adapter: WidgetAdapter = {
  name: "next",
  // The journeys' contract types come from the old public types until the
  // element's `public-api` types replace them; the element decodes its input.
  mount: async (config, options) => ({
    ...(await mountYieldWidget(config as HostInput, options)),
    // The root provides `ExternalNavigation` per Widget Instance (spec §4);
    // the issue adding the Ledger Live redirect (20) backs this with its fake.
    externalNavigations: () => {
      throw new Error(
        "externalNavigations needs the ExternalNavigation fake (issue 20)."
      );
    },
  }),
  // The element has no animation switch yet: it runs its CSS animations,
  // and the Design System issues (07, 10) decide how tests skip them.
  setAnimations: () => {},
};
