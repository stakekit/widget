import {
  Context,
  Effect,
  Equal,
  FiberHandle,
  Layer,
  Predicate,
  Ref,
  Schema,
  type Scope,
  Stream,
  Struct,
  SubscriptionRef,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { createInstance, type i18n as I18n, type TFunction } from "i18next";

import type { HostProfile } from "#legacy/services/config/host-profile.ts";
import translationEN from "#legacy/services/translation/English/translations.json" with { type: "json" };
import utilaTranslationsEN from "#legacy/services/translation/English/utila-variant.json" with { type: "json" };
import translationFR from "#legacy/services/translation/French/translations.json" with { type: "json" };
import utilaTranslationsFR from "#legacy/services/translation/French/utila-variant.json" with { type: "json" };
import { mergeDeep } from "#legacy/services/translation/internal/merge-deep.ts";

import {
  WidgetConfigService,
  type WidgetConfig,
} from "../config/widget-config.ts";

/**
 * Copy that `<yield-widget>` adds to the old package's translations; merged
 * over them, in every language.
 */
const widgetNextTranslations = {
  en: {
    widget_refused: {
      title: "Only one widget per page",
      description: "This page already shows a Yield widget.",
    },
  },
  fr: {
    widget_refused: {
      title: "Un seul widget par page",
      description: "Cette page affiche déjà un widget Yield.",
    },
  },
} as const;

const localResources = {
  en: { translation: { ...translationEN, ...widgetNextTranslations.en } },
  fr: { translation: { ...translationFR, ...widgetNextTranslations.fr } },
};

type SupportedLanguage = "en" | "fr";

const supportedLanguages: ReadonlyArray<SupportedLanguage> = ["en", "fr"];

const ApiErrorTranslations = Schema.Record(Schema.String, Schema.Unknown);
type ApiErrorTranslations = typeof ApiErrorTranslations.Type;

type WidgetTranslationSettings = Pick<
  WidgetConfig,
  "customTranslations" | "language"
> &
  Pick<HostProfile, "translationOverlay">;

/**
 * The widget's copy in one language: `t` reads the current resources, so a
 * new `Translator` is published whenever the language or the resources
 * change, and a component holding it renders again.
 */
export type Translator = Readonly<{
  language: SupportedLanguage;
  t: TFunction;
  /** Copy `<yield-widget>` adds, which the old resources' key types lack. */
  tNext: (key: WidgetNextKey) => string;
}>;

type WidgetNextKey = {
  [
    Group in keyof (typeof widgetNextTranslations)["en"]
  ]: `${Group & string}.${keyof (typeof widgetNextTranslations)["en"][Group] & string}`;
}[keyof (typeof widgetNextTranslations)["en"]];

const resolveSupportedLanguage = (
  configured: SupportedLanguage | undefined
): SupportedLanguage => {
  if (configured) return configured;
  // The browser's most preferred language.
  const detected =
    globalThis.navigator?.languages?.[0] ?? globalThis.navigator?.language;
  return detected?.split("-")[0] === "fr" ? "fr" : "en";
};

const createI18n = (): I18n => {
  const instance = createInstance();
  void instance.init({
    resources: structuredClone(localResources),
    lng: resolveSupportedLanguage(undefined),
    supportedLngs: [...supportedLanguages],
    fallbackLng: "en",
    initAsync: false,
    interpolation: { escapeValue: false },
    returnEmptyString: true,
  });
  instance.services.formatter?.add("lowercase", (value: string) =>
    value.toLowerCase()
  );
  return instance;
};

const translatorOf = (i18n: I18n): Translator => ({
  language: i18n.language === "fr" ? "fr" : "en",
  // A fresh function per publication, so a holder sees a new value.
  t: i18n.getFixedT(i18n.language),
  tNext: (key) => {
    const [group, name] = key.split(".");
    const resources: unknown = i18n.getResource(
      i18n.language,
      "translation",
      `${group}.${name}`
    );
    return typeof resources === "string" ? resources : key;
  },
});

/**
 * Copy without a Widget Instance, in the browser's language: the notices
 * shown when no Widget Configuration exists or the instance failed.
 */
export const standaloneTranslator = (): Translator =>
  translatorOf(createI18n());

const composeResources = ({
  apiErrors,
  settings,
  language,
}: {
  readonly apiErrors: ApiErrorTranslations | undefined;
  readonly settings: WidgetTranslationSettings;
  readonly language: SupportedLanguage;
}) =>
  mergeDeep(
    localResources,
    settings.translationOverlay === "utila"
      ? {
          en: { translation: utilaTranslationsEN },
          fr: { translation: utilaTranslationsFR },
        }
      : {},
    apiErrors ? { [language]: { translation: { errors: apiErrors } } } : {},
    settings.customTranslations ?? {}
  );

const reconcileWidgetI18n = (
  i18n: I18n,
  language: SupportedLanguage,
  resources: Readonly<Record<string, unknown>>
) => {
  for (const [resourceLanguage, bundle] of Object.entries(resources)) {
    i18n.removeResourceBundle(resourceLanguage, "translation");
    i18n.addResourceBundle(
      resourceLanguage,
      "translation",
      Predicate.isObject(bundle) ? bundle.translation : undefined,
      true,
      true
    );
  }
  void i18n.changeLanguage(language);
};

const makeWidgetTranslation = Effect.fn("makeWidgetTranslation")(
  function* (): Effect.fn.Return<
    WidgetTranslation["Service"],
    never,
    HttpClient.HttpClient | Scope.Scope | WidgetConfigService
  > {
    const config = yield* WidgetConfigService;
    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.filterStatusOk
    );
    const i18n = createI18n();
    const apiErrorsByLanguage = yield* Ref.make(
      new Map<SupportedLanguage, ApiErrorTranslations>()
    );
    // Holds the enrichment for the latest configuration only: each new
    // configuration interrupts the previous one, so a superseded response is
    // never cached or applied.
    const enrichment = yield* FiberHandle.make<void>();
    const translator = yield* SubscriptionRef.make(translatorOf(i18n));

    const reconcile = Effect.fn("WidgetTranslation.reconcile")(function* (
      settings: WidgetTranslationSettings,
      apiErrors: ApiErrorTranslations | undefined
    ) {
      const language = resolveSupportedLanguage(settings.language);
      yield* Effect.sync(() =>
        reconcileWidgetI18n(
          i18n,
          language,
          composeResources({ apiErrors, settings, language })
        )
      );
      yield* SubscriptionRef.set(translator, translatorOf(i18n));
    });

    const enrich = Effect.fn("WidgetTranslation.enrich")(
      function* (
        settings: WidgetTranslationSettings,
        language: SupportedLanguage
      ) {
        const apiErrors = yield* client
          .get(
            `https://i18n.stakek.it/locales/${encodeURIComponent(language)}/errors.json`
          )
          .pipe(
            Effect.flatMap(
              HttpClientResponse.schemaBodyJson(ApiErrorTranslations)
            )
          );
        yield* Ref.update(apiErrorsByLanguage, (current) =>
          new Map(current).set(language, apiErrors)
        );
        yield* reconcile(settings, apiErrors);
      },
      (effect) => Effect.ignore(effect)
    );

    const applyConfig = Effect.fn("WidgetTranslation.applyConfig")(function* (
      settings: WidgetTranslationSettings
    ) {
      yield* FiberHandle.clear(enrichment);
      const language = resolveSupportedLanguage(settings.language);
      const cachedErrors = (yield* Ref.get(apiErrorsByLanguage)).get(language);
      yield* reconcile(settings, cachedErrors);
      if (cachedErrors) return;
      yield* FiberHandle.run(enrichment, enrich(settings, language));
    });

    const settingsOf = (settings: WidgetConfig): WidgetTranslationSettings => ({
      ...Struct.pick(settings, ["customTranslations", "language"]),
      translationOverlay: settings.hostProfile.translationOverlay,
    });

    // Local resources are applied before the service is exposed; remote
    // error copy and later configurations follow in the background for the
    // life of the Widget Instance.
    yield* applyConfig(settingsOf(yield* config.current));
    yield* config.values.pipe(
      Stream.map(settingsOf),
      Stream.changesWith(
        (next, previous) =>
          next.language === previous.language &&
          next.translationOverlay === previous.translationOverlay &&
          Equal.equals(next.customTranslations, previous.customTranslations)
      ),
      Stream.drop(1),
      Stream.runForEach(applyConfig),
      Effect.forkScoped({ startImmediately: true })
    );

    return WidgetTranslation.of({
      translators: SubscriptionRef.changes(translator),
    });
  }
);

/**
 * The widget's copy for one Widget Instance (spec §4): the host's language
 * and `customTranslations` over the bundled resources, the Host Profile's
 * overlay, and the API's error copy once loaded. The root subscribes to
 * `translators` and shares the latest.
 */
export class WidgetTranslation extends Context.Service<
  WidgetTranslation,
  {
    /** The current `Translator`, then one per change. */
    readonly translators: Stream.Stream<Translator>;
  }
>()("@stakekit/widget-next/services/translation/WidgetTranslation") {
  static readonly layerNoDeps = Layer.effect(
    WidgetTranslation,
    makeWidgetTranslation()
  );

  static readonly layer = this.layerNoDeps.pipe(
    Layer.provide(FetchHttpClient.layer)
  );
}
