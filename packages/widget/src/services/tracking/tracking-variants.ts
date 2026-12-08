// The core SDK: the default entry also bundles session recording (rrweb) and
// targeting, which the Widget never enables. The equivalent ESM loader
// (`src/loaders/loader-module-core`) declares no default export.
import mixpanel from "mixpanel-browser/dist/mixpanel-core.cjs";

import type { SKTrackingConfig } from "../../public-api/types";

export const initMixpanel = (token: string) => mixpanel.init(token);

export const tracking: SKTrackingConfig = {
  trackEvent: (...args) => {
    mixpanel.track(...args);
  },
  trackPageView: (page, props) => {
    mixpanel.track_pageview({ page, ...(props && { props }) });
  },
};
