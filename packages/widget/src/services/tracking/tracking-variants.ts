// The full build: on a page where the host's Mixpanel left a recording in the
// origin's shared registry, Mixpanel loads its recorder, and the core build
// rejects that load as an unhandled rejection on the host page.
import mixpanel from "mixpanel-browser";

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
