import { Context } from "effect";

/**
 * Whether the page the Widget Instance is on shows. The root provides it from
 * Effect UI, which services do not import.
 */
export class PageVisibility extends Context.Service<
  PageVisibility,
  {
    readonly get: () => boolean;
    /** Calls `listener` on every change; returns the unsubscribe. */
    readonly subscribe: (listener: (visible: boolean) => void) => () => void;
  }
>()(
  "@stakekit/widget/services/external-requests/page-visibility/PageVisibility"
) {}
