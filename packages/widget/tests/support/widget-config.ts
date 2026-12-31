import { Effect, Layer } from "effect";

import {
  checkHostConfiguration,
  type HostConfiguration,
} from "../../src/services/config/host-configuration.ts";
import type { WidgetConfig as WidgetConfiguration } from "../../src/services/config/widget-config-model.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";

type ConnectOptions = {
  readonly isLedgerLive?: boolean;
  /** The document URL as the element connected. */
  readonly href?: string;
};

const accepted = (host: HostConfiguration, options: ConnectOptions) => {
  const check = checkHostConfiguration(host, undefined, {
    href: options.href ?? "https://host.test/",
    isLedgerLive: options.isLedgerLive ?? false,
  });
  if (check._tag !== "Accepted") {
    throw new Error(
      `expected an accepted configuration: ${JSON.stringify(check.issues)}`
    );
  }
  return check;
};

/** The Widget Configuration the element checks `host` into. */
export const getTestWidgetConfig = (
  host: HostConfiguration,
  options: ConnectOptions = {}
): WidgetConfiguration => accepted(host, options).configuration;

/** The Widget Configuration service of a Widget Instance mounted with `host`. */
export const widgetConfigLayer = (
  host: HostConfiguration,
  options: ConnectOptions = {}
): Layer.Layer<WidgetConfigService> =>
  Layer.effect(
    WidgetConfigService,
    Effect.suspend(() => {
      const check = accepted(host, options);
      return WidgetConfigService.make(check.configuration, check.initParams);
    })
  );
