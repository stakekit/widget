import { Effect } from "effect";

import type { InstanceSeed } from "../../src/app/widget-instance.ts";
import {
  checkHostConfiguration,
  type HostInput,
} from "../../src/services/config/host-configuration.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";

/** A document URL without init params. */
export const plainHref = "https://host.test/";

/** The Widget Instance the element starts for `host`, as on its first flush. */
export const instanceSeed = (
  host: HostInput,
  href = plainHref
): Effect.Effect<InstanceSeed> =>
  Effect.gen(function* () {
    const check = checkHostConfiguration(host, undefined, href);
    if (check._tag !== "Accepted") {
      return yield* Effect.die(new Error("expected an accepted configuration"));
    }
    return {
      service: yield* WidgetConfigService.make(
        check.configuration,
        check.initParams
      ),
      configuration: check.configuration,
      initParams: check.initParams,
    };
  });
