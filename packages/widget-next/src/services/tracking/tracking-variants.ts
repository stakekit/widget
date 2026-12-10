// The full build: on a page where the host's Mixpanel left a recording in the
// origin's shared registry, Mixpanel loads its recorder, and the core build
// rejects that load as an unhandled rejection on the host page.
import mixpanel from "mixpanel-browser";

export const initMixpanel = (token: string) => mixpanel.init(token);

/** The Zerion host's Mixpanel copy of the widget's tracking. */
export const tracking = {
  trackEvent: (event: string, properties?: Record<string, unknown>) => {
    mixpanel.track(event, properties);
  },
  trackPageView: (page: string, props?: Record<string, unknown>) => {
    mixpanel.track_pageview({ page, ...(props && { props }) });
  },
};
