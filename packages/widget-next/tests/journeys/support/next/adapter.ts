/**
 * The `journeys-next` adapter: creates `<yield-widget>` and sets its
 * properties through 04's `mountYieldWidget`.
 */
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import {
  mountYieldWidget,
} from "../../../support/mount-yield-widget.ts";
import type { WidgetAdapter } from "../adapter.ts";
import { emulateMediaFeature } from "../emulated-media.ts";

/**
 * Tests skip the Widget's animations, as the legacy adapter's
 * `MotionGlobalConfig.skipAnimations` does: every motion token and every
 * script-driven animation (`DisplayPreferences.reducedMotion`) follows
 * `prefers-reduced-motion`, so the page emulates `reduce` until a test
 * enables animations.
 */
let animations = false;

const applyMotion = () =>
  emulateMediaFeature("prefers-reduced-motion", animations ? "" : "reduce");

export const adapter: WidgetAdapter = {
  name: "next",
  // The journeys' contract types come from the old public types until the
  // element's `public-api` types replace them; the element decodes its input.
  mount: async (config, options) => {
    await applyMotion();
    return {
      ...(await mountYieldWidget(config as HostInput, options)),
    // The root provides `ExternalNavigation` per Widget Instance (spec §4);
    // the issue adding the Ledger Live redirect (20) backs this with its fake.
      externalNavigations: () => {
        throw new Error(
          "externalNavigations needs the ExternalNavigation fake (issue 20)."
        );
      },
    };
  },
  // `mount` applies the switch before it renders; a switch while mounted
  // applies at the page's next CDP round trip.
  setAnimations: (enabled) => {
    animations = enabled;
    void applyMotion();
  },
};
