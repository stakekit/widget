import { Effect, Equal, Stream } from "effect";
import { Reactivity } from "effect/reactivity";

import { enterableYieldsOf } from "../services/config/external-provider-snapshot.ts";
import { WidgetConfigService } from "../services/config/widget-config.ts";
import { resourceInvalidationKeys } from "../services/resource-invalidation.ts";

/**
 * Reads the yields and the token catalogue again once the host lets the user
 * enter others: the API sources close the rest as they answer, so a cached
 * answer still has the ones before.
 */
export const enterableYieldsRefresh = Stream.unwrap(
  Effect.gen(function* () {
    const config = yield* WidgetConfigService;
    const reactivity = yield* Reactivity.Reactivity;
    return config.values.pipe(
      Stream.map(({ externalProviders }) =>
        enterableYieldsOf(externalProviders)
      ),
      Stream.changesWith((previous, next) => Equal.equals(previous, next)),
      Stream.drop(1),
      Stream.tap(() =>
        reactivity.invalidate(resourceInvalidationKeys.enterableYields())
      )
    );
  })
);
