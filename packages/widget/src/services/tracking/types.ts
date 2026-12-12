import type { MarketId } from "../../domain/borrow/ids.ts";
import type { YieldPendingActionType } from "../../domain/earn/action-models.ts";
import type {
  ValidatorAddress,
  YieldId,
} from "../../domain/identity/identifiers.ts";
import type {
  SKTrackEvent,
  SKTrackEventDetail,
  SKTrackEventProperties,
  SKTrackPage,
  SKTrackPageDetail,
  SKTrackPageProperties,
} from "../../domain/tracking/contract.ts";

/** Omit the second argument only for names whose properties allow `{}`. */
type TrackingArgs<Properties> =
  | [
      name: {
        [Name in keyof Properties]: Record<
          never,
          never
        > extends Properties[Name]
          ? Name
          : never;
      }[keyof Properties],
    ]
  | {
      [Name in keyof Properties]: [
        name: Name,
        properties: keyof Properties[Name] extends never
          ? Readonly<Record<string, never>>
          : Properties[Name],
      ];
    }[keyof Properties];

export type TrackEventArgs = TrackingArgs<
  SKTrackEventProperties<
    YieldId,
    MarketId,
    ValidatorAddress,
    YieldPendingActionType
  >
>;
export type TrackPageArgs = TrackingArgs<SKTrackPageProperties>;

/** The argument tuples above keep each name paired with its properties. */
const eventDetailOf = <Event extends SKTrackEvent>(
  event: Event,
  properties: SKTrackEventProperties[Event]
): SKTrackEventDetail<Event> => ({ event, properties });

const pageDetailOf = <Page extends SKTrackPage>(
  page: Page,
  properties: SKTrackPageProperties[Page]
): SKTrackPageDetail<Page> => ({ page, properties });

/**
 * `yield-track`'s detail for `event`: its properties, or `{}` for an event
 * that sends none.
 */
export const trackEventDetail = (
  ...[event, properties]: TrackEventArgs
): SKTrackEventDetail => eventDetailOf<SKTrackEvent>(event, properties ?? {});

/**
 * `yield-page-view`'s detail for `page`: its properties, or `{}` for a view
 * that sends none.
 */
export const trackPageDetail = (
  ...[page, properties]: TrackPageArgs
): SKTrackPageDetail => pageDetailOf<SKTrackPage>(page, properties ?? {});
