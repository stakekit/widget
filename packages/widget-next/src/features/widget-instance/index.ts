import { Schema, type Stream } from "effect";
import { Component } from "effect/ui";

import type { GeoBlockService } from "#legacy/services/geoblocking.ts";
import type { InitParams } from "#legacy/services/wallet/init-params.ts";

import type { WidgetConfig } from "../../services/config/widget-config.ts";
import type { Translator } from "../../services/translation/widget-translation.ts";

/** Whether the API refused this region, and where the user is. */
type GeoBlockState = Stream.Success<GeoBlockService["Service"]["states"]>;

/**
 * What the root shares with every component of a Widget Instance (spec §4):
 * the Widget Configuration, the init params decoded at connect, the copy in
 * the current language and the geo-blocking state. Services stay their
 * authority; components read them here and change them through service
 * Commands.
 */
export type WidgetInstanceShare = Readonly<{
  configuration: WidgetConfig;
  initParams: InitParams;
  translator: Translator;
  geoBlock: GeoBlockState;
}>;

/** Held values: service-owned and compared by reference. */
export const WidgetInstanceShareSchema = Schema.declare(
  (value: unknown): value is WidgetInstanceShare =>
    typeof value === "object" &&
    value !== null &&
    "configuration" in value &&
    "initParams" in value &&
    "translator" in value &&
    "geoBlock" in value
);

/** The shared key of the root's `WidgetInstanceShare`. */
export const WidgetInstanceKey = Component.sharedKey({
  name: "WidgetInstance",
  schema: WidgetInstanceShareSchema,
});

export {
  networkLogo,
  type ResolvedTokenLogo,
  tokenLogo,
  type TokenLogoOptions,
} from "./model/token-logo.ts";
