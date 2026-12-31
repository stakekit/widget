import { Effect } from "effect";

import type { InstanceSeed } from "../../src/app/widget-instance.ts";
import {
  checkHostConfiguration,
  type HostInput,
} from "../../src/services/config/host-configuration.ts";
import type { ConnectContext } from "../../src/services/config/widget-config.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";

/** A document without init params, outside Ledger Live. */
export const plainConnect: ConnectContext = {
  href: "https://host.test/",
  isLedgerLive: false,
};

/** The Widget Instance the element starts for `host`, as on its first flush. */
export const instanceSeed = (
  host: HostInput,
  connect: ConnectContext = plainConnect
): Effect.Effect<InstanceSeed> =>
  Effect.gen(function* () {
    const check = checkHostConfiguration(host, undefined, connect);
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
