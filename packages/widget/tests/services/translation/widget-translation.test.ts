import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import { Deferred, Effect, Layer, Ref } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import type { SKAppProps } from "../../../src/public-api/react-types";
import type {
  SettingsProps,
  SKHostVariant,
} from "../../../src/public-api/types";
import { WidgetConfigService } from "../../../src/services/config/widget-config";
import translationEN from "../../../src/services/translation/English/translations.json";
import translationFR from "../../../src/services/translation/French/translations.json";
import {
  composeWidgetTranslationResources,
  createWidgetI18nInstance,
  reconcileWidgetI18n,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation";

const makeSettings = (
  overrides: Partial<
    Pick<
      SettingsProps,
      "customTranslations" | "disableInjectedProviderDiscovery" | "language"
    >
  > & { readonly variant?: Exclude<SKHostVariant, "zerion"> } = {}
): SKAppProps => ({
  apiKey: "test-key",
  variant: "default",
  ...overrides,
});

const makeTranslationLayer = (
  initial: SKAppProps,
  load: (language: string) => Effect.Effect<Readonly<Record<string, unknown>>>
) => {
  const configLayer = WidgetConfigService.layer(initial);
  const httpClientLayer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) => {
      const language = url.pathname.split("/").at(-2) ?? "";

      return load(language).pipe(
        Effect.map((body) =>
          HttpClientResponse.fromWeb(
            request,
            new Response(JSON.stringify(body), {
              headers: { "content-type": "application/json" },
              status: 200,
            })
          )
        )
      );
    })
  );

  const translationLayer = WidgetTranslation.layerNoDeps.pipe(
    Layer.provide(Layer.merge(configLayer, httpClientLayer))
  );
  return Layer.merge(configLayer, translationLayer);
};

const expectEventually = <T>(read: () => T, expected: T) =>
  Effect.promise(() => expect.poll(read).toBe(expected));

describe("WidgetTranslation", () => {
  it.effect(
    "exposes initialized local resources while enrichment is pending",
    () =>
      Effect.gen(function* () {
        const initial = makeSettings({
          customTranslations: {
            en: {
              translation: {
                details: { rewards: { receive_output: "INITIALIZED" } },
              },
            },
          },
        });
        const loadStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translation = yield* WidgetTranslation;

            expect(translation.i18n.t("details.rewards.receive_output")).toBe(
              "INITIALIZED"
            );
            yield* Deferred.await(loadStarted);
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer(initial, () =>
              Deferred.succeed(loadStarted, undefined).pipe(
                Effect.andThen(Effect.never)
              )
            )
          )
        );
      })
  );

  it.effect("owns exact live reconciliation and API/host precedence", () =>
    Effect.gen(function* () {
      const initial = makeSettings({
        customTranslations: {
          en: {
            translation: {
              details: { rewards: { receive_output: "CUSTOM" } },
              errors: { shared: "HOST" },
            },
          },
        },
        variant: "utila",
      });
      const loaded = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translation = yield* WidgetTranslation;
          const config = yield* WidgetConfigService;

          expect(translation.i18n.t("details.rewards.receive_output")).toBe(
            "CUSTOM"
          );
          // Utila renames only the Earn tab; the form keeps "Earn" so a
          // lending yield never reads as staking.
          expect(translation.i18n.t("details.tabs.earn")).toBe("Stake");
          expect(translation.i18n.t("details.earn")).toBe("Earn");

          yield* Deferred.await(loaded);
          yield* expectEventually(
            () => translation.i18n.t("errors.shared"),
            "HOST"
          );
          expect(translation.i18n.t("errors.stale")).toBe("API");

          yield* config.update(makeSettings());
          yield* expectEventually(
            () => translation.i18n.t("details.rewards.receive_output"),
            "You'll receive"
          );
          expect(translation.i18n.t("details.tabs.earn")).toBe("Earn");
          expect(translation.i18n.t("errors.shared")).toBe("REMOTE");
          expect(translation.i18n.t("errors.stale")).toBe("API");
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(initial, () =>
            Deferred.succeed(loaded, undefined).pipe(
              Effect.as({ shared: "REMOTE", stale: "API" })
            )
          )
        )
      );
    })
  );

  it.effect(
    "does not apply a stale language response after config changes",
    () =>
      Effect.gen(function* () {
        const initial = makeSettings({ language: "en" });
        const englishStarted = yield* Deferred.make<void>();
        const releaseEnglish = yield* Deferred.make<void>();
        const frenchStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translation = yield* WidgetTranslation;
            const config = yield* WidgetConfigService;
            yield* Deferred.await(englishStarted);

            yield* config.update(makeSettings({ language: "fr" }));
            yield* Deferred.await(frenchStarted);
            yield* expectEventually(
              () => translation.i18n.t("errors.shared"),
              "FR_CURRENT"
            );

            yield* Deferred.succeed(releaseEnglish, undefined);
            yield* Effect.yieldNow;
            expect(translation.i18n.language).toBe("fr");
            expect(translation.i18n.t("errors.shared")).toBe("FR_CURRENT");
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer(initial, (language) => {
              if (language === "fr") {
                return Deferred.succeed(frenchStarted, undefined).pipe(
                  Effect.as({ shared: "FR_CURRENT" })
                );
              }

              return Deferred.succeed(englishStarted, undefined).pipe(
                Effect.andThen(Deferred.await(releaseEnglish)),
                Effect.as({ shared: "EN_STALE" })
              );
            })
          )
        );
      })
  );

  it.effect("interrupts in-flight enrichment when the language changes", () =>
    Effect.gen(function* () {
      const initial = makeSettings({ language: "en" });
      const englishStarted = yield* Deferred.make<void>();
      const englishInterrupted = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translation = yield* WidgetTranslation;
          const config = yield* WidgetConfigService;
          yield* Deferred.await(englishStarted);

          yield* config.update(makeSettings({ language: "fr" }));
          yield* Deferred.await(englishInterrupted);
          yield* expectEventually(
            () => translation.i18n.t("errors.shared"),
            "FR_CURRENT"
          );
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(initial, (language) => {
            if (language === "fr") {
              return Effect.succeed({ shared: "FR_CURRENT" });
            }

            return Deferred.succeed(englishStarted, undefined).pipe(
              Effect.andThen(Effect.never),
              Effect.onInterrupt(() =>
                Deferred.succeed(englishInterrupted, undefined).pipe(
                  Effect.asVoid
                )
              )
            );
          })
        )
      );
    })
  );

  it.live("ignores unrelated config changes while enrichment is pending", () =>
    Effect.gen(function* () {
      const initial = makeSettings({ language: "en" });
      const loadCount = yield* Ref.make(0);
      const loadStarted = yield* Deferred.make<void>();
      const releaseLoad = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translation = yield* WidgetTranslation;
          const config = yield* WidgetConfigService;
          yield* Deferred.await(loadStarted);

          yield* config.update(
            makeSettings({
              disableInjectedProviderDiscovery: true,
              language: "en",
            })
          );
          yield* Effect.sleep("20 millis");
          yield* Deferred.succeed(releaseLoad, undefined);
          yield* expectEventually(
            () => translation.i18n.t("errors.shared"),
            "REMOTE"
          );

          expect(yield* Ref.get(loadCount)).toBe(1);
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(initial, () =>
            Ref.updateAndGet(loadCount, (count) => count + 1).pipe(
              Effect.tap(() => Deferred.succeed(loadStarted, undefined)),
              Effect.andThen(Deferred.await(releaseLoad)),
              Effect.as({ shared: "REMOTE" })
            )
          )
        )
      );
    })
  );

  it.effect(
    "does not cache an older same-language response that resolves last",
    () =>
      Effect.gen(function* () {
        const initial = makeSettings({ language: "en" });
        const loadCount = yield* Ref.make(0);
        const firstStarted = yield* Deferred.make<void>();
        const releaseFirst = yield* Deferred.make<void>();
        const secondStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translation = yield* WidgetTranslation;
            const config = yield* WidgetConfigService;
            yield* Deferred.await(firstStarted);

            yield* config.update(
              makeSettings({
                customTranslations: {
                  en: { translation: { details: { earn: "CUSTOM" } } },
                },
                language: "en",
              })
            );
            yield* Deferred.await(secondStarted);
            yield* expectEventually(
              () => translation.i18n.t("errors.shared"),
              "NEW"
            );

            yield* Deferred.succeed(releaseFirst, undefined);
            yield* Effect.yieldNow;
            yield* config.update(
              makeSettings({ language: "en", variant: "utila" })
            );
            yield* expectEventually(
              () => translation.i18n.t("details.tabs.earn"),
              "Stake"
            );
            expect(translation.i18n.t("errors.shared")).toBe("NEW");
            expect(yield* Ref.get(loadCount)).toBe(2);
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer(initial, () =>
              Ref.updateAndGet(loadCount, (count) => count + 1).pipe(
                Effect.flatMap((call) => {
                  if (call === 1) {
                    return Deferred.succeed(firstStarted, undefined).pipe(
                      Effect.andThen(Deferred.await(releaseFirst)),
                      Effect.as({ shared: "OLD" })
                    );
                  }

                  return Deferred.succeed(secondStarted, undefined).pipe(
                    Effect.as({ shared: "NEW" })
                  );
                })
              )
            )
          )
        );
      })
  );

  it.effect("creates a clean i18next instance for each scoped generation", () =>
    Effect.gen(function* () {
      const acquire = (settings: SKAppProps) =>
        Effect.scoped(WidgetTranslation).pipe(
          Effect.provide(
            makeTranslationLayer(settings, () => Effect.succeed({}))
          )
        );
      const first = yield* acquire(
        makeSettings({
          customTranslations: {
            en: {
              translation: {
                details: { rewards: { receive_output: "FIRST" } },
              },
            },
          },
        })
      );
      const second = yield* acquire(makeSettings());

      expect(first.i18n).not.toBe(second.i18n);
      expect(first.i18n.t("details.rewards.receive_output")).toBe("FIRST");
      expect(second.i18n.t("details.rewards.receive_output")).toBe(
        "You'll receive"
      );
    })
  );
});

const translationKeyPaths = (tree: object, prefix = ""): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? translationKeyPaths(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );

describe("WidgetTranslation resource ownership", () => {
  it("defines the same full key tree in English and French", () => {
    expect(translationKeyPaths(translationFR).sort()).toEqual(
      translationKeyPaths(translationEN).sort()
    );
  });

  it("defines complete local error fallbacks", () => {
    for (const fallback of [
      ...Object.values(translationEN.errors),
      ...Object.values(translationFR.errors),
    ]) {
      expect(fallback).toEqual({
        title: expect.any(String),
        details: expect.any(String),
        solution: expect.any(String),
      });
    }
  });

  it("gives a Utila host its staking wording in French as in English", () => {
    const resources = composeWidgetTranslationResources({
      apiErrors: undefined,
      customTranslations: undefined,
      language: "fr",
      translationOverlay: "utila",
    });
    expect(resources).toMatchObject({
      en: { translation: { details: { earn_with: "Stake with" } } },
      fr: { translation: { details: { earn_with: "Staker avec" } } },
    });
  });

  it("uses local error copy only while the API catalog omits the identity", () => {
    const local = composeWidgetTranslationResources({
      apiErrors: undefined,
      customTranslations: undefined,
      language: "en",
      translationOverlay: "none",
    });
    expect(local).toMatchObject({
      en: {
        translation: {
          errors: {
            KaminoLendingInsufficientSolForRentError: {
              title: "Insufficient SOL for account rent",
            },
          },
        },
      },
    });

    const enriched = composeWidgetTranslationResources({
      apiErrors: {
        KaminoLendingInsufficientSolForRentError: {
          title: "REMOTE TITLE",
          details: "REMOTE DETAILS",
          solution: "REMOTE SOLUTION",
        },
      },
      customTranslations: {
        en: {
          translation: {
            errors: {
              KaminoLendingInsufficientSolForRentError: {
                title: "HOST TITLE",
              },
            },
          },
        },
      },
      language: "en",
      translationOverlay: "none",
    });
    expect(enriched).toMatchObject({
      en: {
        translation: {
          errors: {
            KaminoLendingInsufficientSolForRentError: {
              title: "HOST TITLE",
              details: "REMOTE DETAILS",
              solution: "REMOTE SOLUTION",
            },
          },
        },
      },
      fr: {
        translation: {
          errors: {
            KaminoLendingInsufficientSolForRentError: {
              title: "SOL insuffisant pour le loyer du compte",
            },
          },
        },
      },
    });
  });

  it("replaces omitted keys when reconciling a live generation", () => {
    const i18n = createWidgetI18nInstance();
    reconcileWidgetI18n({
      i18n,
      language: "en",
      resources: composeWidgetTranslationResources({
        apiErrors: { removed: "OLD" },
        customTranslations: undefined,
        language: "en",
        translationOverlay: "none",
      }),
    });
    expect(i18n.t("errors.removed")).toBe("OLD");

    reconcileWidgetI18n({
      i18n,
      language: "en",
      resources: composeWidgetTranslationResources({
        apiErrors: undefined,
        customTranslations: undefined,
        language: "en",
        translationOverlay: "none",
      }),
    });
    expect(i18n.exists("errors.removed")).toBe(false);
  });

  it("renders a host override of an empty string as blank copy", () => {
    const i18n = createWidgetI18nInstance();
    reconcileWidgetI18n({
      i18n,
      language: "en",
      resources: composeWidgetTranslationResources({
        apiErrors: undefined,
        customTranslations: { en: { translation: { shared: { amount: "" } } } },
        language: "en",
        translationOverlay: "none",
      }),
    });

    expect(i18n.t("shared.amount")).toBe("");
  });
});

describe("WidgetTranslation browser language", () => {
  const browserLanguages = (languages: ReadonlyArray<string>) =>
    vi.stubGlobal("navigator", { languages, language: languages[0] });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    { languages: ["fr-CA", "en-US"], expected: "fr" },
    { languages: ["fr"], expected: "fr" },
    { languages: ["de-DE", "fr-FR"], expected: "en" },
    { languages: [], expected: "en" },
  ])(
    "starts a standalone instance in $expected for $languages",
    ({ languages, expected }) => {
      browserLanguages(languages);

      expect(createWidgetI18nInstance().language).toBe(expected);
    }
  );

  it.effect("follows the browser when the host sets no language", () =>
    Effect.gen(function* () {
      browserLanguages(["fr-BE", "en"]);

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translation = yield* WidgetTranslation;

          expect(translation.i18n.language).toBe("fr");
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(makeSettings(), () => Effect.succeed({}))
        )
      );
    })
  );

  it.effect("prefers the host's language over the browser's", () =>
    Effect.gen(function* () {
      browserLanguages(["fr-FR"]);

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translation = yield* WidgetTranslation;

          expect(translation.i18n.language).toBe("en");
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(makeSettings({ language: "en" }), () =>
            Effect.succeed({})
          )
        )
      );
    })
  );
});
