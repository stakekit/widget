import { Layer, Stream } from "effect";

import {
  standaloneTranslator,
  WidgetTranslation,
} from "../../src/services/translation/widget-translation.ts";

/** The bundled copy alone: the API's error copy is never fetched. */
export const bundledTranslationLayer = Layer.succeed(
  WidgetTranslation,
  WidgetTranslation.of({ translators: Stream.make(standaloneTranslator("en")) })
);
