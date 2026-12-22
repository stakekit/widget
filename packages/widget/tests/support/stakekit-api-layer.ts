import { Layer } from "effect";

import { apiLayer } from "../../src/services/api/runtime.ts";
import type { ApplicationApiIdentity } from "../../src/services/config/widget-bootstrap-snapshot.ts";
import { RichErrorService } from "../../src/services/errors/rich-error-service.ts";
import { GeoBlockService } from "../../src/services/geoblocking.ts";
import { RevealedBalances } from "../../src/services/zama/revealed-balances.ts";
import { bundledTranslationLayer } from "./translation.ts";
import { widgetConfigLayer } from "./widget-config.ts";

const makeTestLayers = (api: ApplicationApiIdentity) => {
  const configLayer = widgetConfigLayer({
    ...api,
    borrowEnabled: true,
    layout: "dashboard",
    variant: "default",
  });
  const richErrorLayer = RichErrorService.layer;
  const geoBlockLayer = GeoBlockService.layer;
  const applicationApiLayer = apiLayer.pipe(
    Layer.provide(RevealedBalances.layer),
    Layer.provide(geoBlockLayer),
    Layer.provide(richErrorLayer),
    Layer.provide(bundledTranslationLayer),
    Layer.provide(configLayer)
  );

  return {
    apiLayer: applicationApiLayer,
    geoBlockLayer,
    richErrorLayer,
  } as const;
};

export const makeTestStakeKitApiLayer = (api: ApplicationApiIdentity) => {
  const { apiLayer, geoBlockLayer, richErrorLayer } = makeTestLayers(api);

  return Layer.mergeAll(apiLayer, geoBlockLayer, richErrorLayer);
};
