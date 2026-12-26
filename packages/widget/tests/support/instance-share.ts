import { Effect } from "effect";

import type { WidgetInstanceShare } from "../../src/features/widget-instance/index.ts";
import type { HostInput } from "../../src/services/config/host-configuration.ts";
import { standaloneTranslator } from "../../src/services/translation/widget-translation.ts";
import { instanceSeed } from "./instance-seed.ts";

/** What a Widget Instance shares for `host`, in English and not geo-blocked. */
export const instanceShare = (host: HostInput = { apiKey: "key" }) =>
  Effect.map(instanceSeed(host), (seed): WidgetInstanceShare => ({
    configuration: seed.configuration,
    initParams: seed.initParams,
    translator: standaloneTranslator(),
    geoBlock: false,
  }));
