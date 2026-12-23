import { Effect, Layer } from "effect";

import { enterableYieldsOf } from "../config/external-provider-snapshot.ts";
import { WidgetConfigService } from "../config/widget-config.ts";
import { RichErrorService } from "../errors/rich-error-service.ts";
import { GeoBlockService } from "../geoblocking.ts";
import { WidgetTranslation } from "../translation/widget-translation.ts";
import {
  WalletBootstrapSource,
  WalletBootstrapSourceReadError,
} from "../wallet/wallet-bootstrap-source.ts";
import { makeBorrowOperations } from "./internal/borrow-operations.ts";
import { makeBorrowResourceSource } from "./internal/borrow-resource-source.ts";
import {
  withClosedYields,
  withOfferedTokens,
} from "./internal/enterable-yields.ts";
import { makeLegacyResourceSource } from "./internal/legacy-resource-source.ts";
import { ApiTransportService } from "./internal/transport.ts";
import { makeYieldOperations } from "./internal/yield-operations.ts";
import { makeYieldResourceSource } from "./internal/yield-resource-source.ts";
import { BorrowOperations, YieldOperations } from "./operations.ts";
import {
  BorrowResourceSource,
  LegacyResourceSource,
  YieldResourceSource,
} from "./resource-sources.ts";

const borrowOperationsLayer = Layer.effect(
  BorrowOperations,
  Effect.gen(function* () {
    const transport = yield* ApiTransportService;
    const richErrors = yield* RichErrorService;
    const widgetConfig = yield* WidgetConfigService;

    return makeBorrowOperations(
      transport.borrow,
      (yield* widgetConfig.current).borrowEnabled,
      richErrors
    );
  })
);

const borrowResourceSourceLayer = Layer.effect(
  BorrowResourceSource,
  Effect.gen(function* () {
    const transport = yield* ApiTransportService;
    const widgetConfig = yield* WidgetConfigService;

    return makeBorrowResourceSource(
      transport.borrow?.read ?? null,
      (yield* widgetConfig.current).borrowEnabled
    );
  })
);

const currentEnterableYields = Effect.map(WidgetConfigService, (config) =>
  Effect.map(config.current, ({ externalProviders }) =>
    enterableYieldsOf(externalProviders)
  )
);

const legacyResourceSourceLayer = Layer.effect(
  LegacyResourceSource,
  Effect.zipWith(
    ApiTransportService,
    currentEnterableYields,
    (transport, enterableYields) =>
      withOfferedTokens(
        makeLegacyResourceSource(transport.legacy),
        enterableYields
      )
  )
);

const yieldOperationsLayer = Layer.effect(
  YieldOperations,
  Effect.gen(function* () {
    const transport = yield* ApiTransportService;
    const richErrors = yield* RichErrorService;
    const translation = yield* WidgetTranslation;
    const geoBlock = yield* GeoBlockService;
    return makeYieldOperations(
      transport.yield,
      richErrors,
      translation,
      geoBlock
    );
  })
);

const yieldResourceSourceLayer = Layer.effect(
  YieldResourceSource,
  Effect.zipWith(
    ApiTransportService,
    currentEnterableYields,
    (transport, enterableYields) =>
      withClosedYields(
        makeYieldResourceSource(transport.yield.read),
        enterableYields
      )
  )
);

const walletBootstrapSourceLayer = Layer.effect(
  WalletBootstrapSource,
  Effect.gen(function* () {
    const yieldSource = yield* YieldResourceSource;

    const mapBootstrapReadError = <A, E>(
      effect: Effect.Effect<A, E>
    ): Effect.Effect<A, WalletBootstrapSourceReadError> =>
      effect.pipe(
        Effect.mapError((cause) =>
          WalletBootstrapSourceReadError.make({ cause })
        )
      );

    return WalletBootstrapSource.of({
      getEnabledWalletNetworks: mapBootstrapReadError(
        yieldSource.getEnabledWalletNetworks
      ),
      getOpportunity: (yieldId) =>
        mapBootstrapReadError(yieldSource.getOpportunity(yieldId)),
    });
  })
);

const capabilityLayer = Layer.mergeAll(
  borrowOperationsLayer,
  borrowResourceSourceLayer,
  legacyResourceSourceLayer,
  yieldOperationsLayer,
  yieldResourceSourceLayer
);

export const apiLayer = Layer.merge(
  capabilityLayer,
  walletBootstrapSourceLayer.pipe(Layer.provide(capabilityLayer))
).pipe(Layer.provide(ApiTransportService.layer));
