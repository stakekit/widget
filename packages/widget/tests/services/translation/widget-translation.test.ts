import { afterEach, describe, expect, it, vi } from "@effect/vitest";
import { Deferred, Effect, Layer, Ref, Stream } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import {
  checkHostConfiguration,
  type HostInput,
} from "../../../src/services/config/host-configuration.ts";
import { WidgetConfigService } from "../../../src/services/config/widget-config.ts";
import translationEN from "../../../src/services/translation/English/translations.json" with { type: "json" };
import translationFR from "../../../src/services/translation/French/translations.json" with { type: "json" };
import {
  standaloneTranslator,
  type Translator,
  WidgetTranslation,
} from "../../../src/services/translation/widget-translation.ts";
import { plainConnect } from "../../support/instance-seed.ts";

type Host = Omit<HostInput, "apiKey">;

/** The Widget Configuration the element checks for `host`. */
const configurationOf = (host: Host = {}) => {
  const check = checkHostConfiguration(
    { apiKey: "test-key", ...host },
    undefined,
    plainConnect
  );
  if (check._tag !== "Accepted") throw new Error("rejected configuration");
  return check;
};

/**
 * The translation service over a configuration starting at `host`, loading
 * the API's error copy for a language with `load`.
 */
const makeTranslationLayer = (
  host: Host,
  load: (language: string) => Effect.Effect<Readonly<Record<string, unknown>>>
) => {
  const initial = configurationOf(host);
  const configLayer = Layer.effect(
    WidgetConfigService,
    WidgetConfigService.make(initial.configuration, initial.initParams)
  );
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

/**
 * The latest `Translator` the service published, followed for the rest of
 * the scope, as the root holds it.
 */
const followTranslator = Effect.gen(function* () {
  const translation = yield* WidgetTranslation;
  let latest: Translator | undefined;
  yield* translation.translators.pipe(
    Stream.runForEach((translator) =>
      Effect.sync(() => {
        latest = translator;
      })
    ),
    Effect.forkScoped({ startImmediately: true })
  );
  return () => {
    if (latest === undefined) throw new Error("no translator yet");
    return latest;
  };
});

/** Applies the configuration the host changed to. */
const updateHost = (host: Host) =>
  Effect.flatMap(WidgetConfigService, (config) =>
    config.apply(configurationOf(host).configuration)
  );

const expectEventually = <T>(read: () => T, expected: T) =>
  Effect.promise(() => expect.poll(read).toBe(expected));

describe("WidgetTranslation", () => {
  it.effect(
    "exposes initialized local resources while enrichment is pending",
    () =>
      Effect.gen(function* () {
        const loadStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translator = yield* followTranslator;

            expect(translator().t("details.rewards.receive_output")).toBe(
              "INITIALIZED"
            );
            yield* Deferred.await(loadStarted);
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer(
              {
                customTranslations: {
                  en: {
                    translation: {
                      details: { rewards: { receive_output: "INITIALIZED" } },
                    },
                  },
                },
                language: "en",
              },
              () =>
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
      const loaded = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translator = yield* followTranslator;

          expect(translator().t("details.rewards.receive_output")).toBe(
            "CUSTOM"
          );
          // Utila renames only the Earn tab; the form keeps "Earn" so a
          // lending yield never reads as staking.
          expect(translator().t("details.tabs.earn")).toBe("Stake");
          expect(translator().t("details.earn")).toBe("Earn");

          yield* Deferred.await(loaded);
          yield* expectEventually(
            () => translator().t("errors.shared"),
            "HOST"
          );
          expect(translator().t("errors.stale")).toBe("API");

          yield* updateHost({ language: "en" });
          yield* expectEventually(
            () => translator().t("details.rewards.receive_output"),
            "You'll receive"
          );
          expect(translator().t("details.tabs.earn")).toBe("Earn");
          expect(translator().t("errors.shared")).toBe("REMOTE");
          expect(translator().t("errors.stale")).toBe("API");
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(
            {
              customTranslations: {
                en: {
                  translation: {
                    details: { rewards: { receive_output: "CUSTOM" } },
                    errors: { shared: "HOST" },
                  },
                },
              },
              language: "en",
              variant: "utila",
            },
            () =>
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
        const englishStarted = yield* Deferred.make<void>();
        const releaseEnglish = yield* Deferred.make<void>();
        const frenchStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translator = yield* followTranslator;
            yield* Deferred.await(englishStarted);

            yield* updateHost({ language: "fr" });
            yield* Deferred.await(frenchStarted);
            yield* expectEventually(
              () => translator().t("errors.shared"),
              "FR_CURRENT"
            );

            yield* Deferred.succeed(releaseEnglish, undefined);
            yield* Effect.yieldNow;
            expect(translator().language).toBe("fr");
            expect(translator().t("errors.shared")).toBe("FR_CURRENT");
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer({ language: "en" }, (language) => {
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
      const englishStarted = yield* Deferred.make<void>();
      const englishInterrupted = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translator = yield* followTranslator;
          yield* Deferred.await(englishStarted);

          yield* updateHost({ language: "fr" });
          yield* Deferred.await(englishInterrupted);
          yield* expectEventually(
            () => translator().t("errors.shared"),
            "FR_CURRENT"
          );
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer({ language: "en" }, (language) => {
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
      const loadCount = yield* Ref.make(0);
      const loadStarted = yield* Deferred.make<void>();
      const releaseLoad = yield* Deferred.make<void>();

      yield* Effect.scoped(
        Effect.gen(function* () {
          const translator = yield* followTranslator;
          yield* Deferred.await(loadStarted);

          yield* updateHost({
            disableInjectedProviderDiscovery: true,
            language: "en",
          });
          yield* Effect.sleep("20 millis");
          yield* Deferred.succeed(releaseLoad, undefined);
          yield* expectEventually(
            () => translator().t("errors.shared"),
            "REMOTE"
          );

          expect(yield* Ref.get(loadCount)).toBe(1);
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer({ language: "en" }, () =>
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
        const loadCount = yield* Ref.make(0);
        const firstStarted = yield* Deferred.make<void>();
        const releaseFirst = yield* Deferred.make<void>();
        const secondStarted = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translator = yield* followTranslator;
            yield* Deferred.await(firstStarted);

            yield* updateHost({
              customTranslations: {
                en: { translation: { details: { earn: "CUSTOM" } } },
              },
              language: "en",
            });
            yield* Deferred.await(secondStarted);
            yield* expectEventually(
              () => translator().t("errors.shared"),
              "NEW"
            );

            yield* Deferred.succeed(releaseFirst, undefined);
            yield* Effect.yieldNow;
            yield* updateHost({ language: "en", variant: "utila" });
            yield* expectEventually(
              () => translator().t("details.tabs.earn"),
              "Stake"
            );
            expect(translator().t("errors.shared")).toBe("NEW");
            expect(yield* Ref.get(loadCount)).toBe(2);
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer({ language: "en" }, () =>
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

  it.effect("keeps each Widget Instance's copy apart", () =>
    Effect.gen(function* () {
      const acquire = (host: Host) =>
        Effect.scoped(followTranslator).pipe(
          Effect.provide(makeTranslationLayer(host, () => Effect.succeed({})))
        );
      const first = yield* acquire({
        customTranslations: {
          en: {
            translation: { details: { rewards: { receive_output: "FIRST" } } },
          },
        },
        language: "en",
      });
      const second = yield* acquire({ language: "en" });

      expect(first().t("details.rewards.receive_output")).toBe("FIRST");
      expect(second().t("details.rewards.receive_output")).toBe(
        "You'll receive"
      );
    })
  );

  it.effect(
    "gives a Utila host its staking wording in French as in English",
    () =>
      Effect.gen(function* () {
        const wording = (language: "en" | "fr") =>
          Effect.scoped(followTranslator).pipe(
            Effect.map((translator) => translator().t("details.earn_with")),
            Effect.provide(
              makeTranslationLayer({ language, variant: "utila" }, () =>
                Effect.succeed({})
              )
            )
          );
        expect(yield* wording("en")).toBe("Stake with");
        expect(yield* wording("fr")).toBe("Staker avec");
      })
  );

  it.effect(
    "uses local error copy only while the API catalog omits the identity",
    () =>
      Effect.gen(function* () {
        const loaded = yield* Deferred.make<void>();
        const release = yield* Deferred.make<void>();

        yield* Effect.scoped(
          Effect.gen(function* () {
            const translator = yield* followTranslator;
            const copy = () => ({
              title: translator().t(
                "errors.KaminoLendingInsufficientSolForRentError.title"
              ),
              details: translator().t(
                "errors.KaminoLendingInsufficientSolForRentError.details"
              ),
            });
            yield* Deferred.await(loaded);
            expect(copy().title).toBe("HOST TITLE");
            expect(copy().details).not.toBe("REMOTE DETAILS");

            yield* Deferred.succeed(release, undefined);
            yield* expectEventually(() => copy().details, "REMOTE DETAILS");
            // The host's copy wins over the API's.
            expect(copy().title).toBe("HOST TITLE");

            yield* updateHost({ language: "fr" });
            yield* expectEventually(
              () => copy().title,
              "SOL insuffisant pour le loyer du compte"
            );
          })
        ).pipe(
          Effect.provide(
            makeTranslationLayer(
              {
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
              },
              (language) =>
                language === "en"
                  ? Deferred.succeed(loaded, undefined).pipe(
                      Effect.andThen(Deferred.await(release)),
                      Effect.as({
                        KaminoLendingInsufficientSolForRentError: {
                          title: "REMOTE TITLE",
                          details: "REMOTE DETAILS",
                          solution: "REMOTE SOLUTION",
                        },
                      })
                    )
                  : Effect.never
            )
          )
        );
      })
  );

  it.effect("drops copy a host no longer provides", () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const translator = yield* followTranslator;
          expect(translator().t("errors.removed")).toBe("OLD");

          yield* updateHost({ language: "en" });
          yield* expectEventually(
            () => translator().t("errors.removed"),
            "errors.removed"
          );
        })
      ).pipe(
        Effect.provide(
          makeTranslationLayer(
            {
              customTranslations: {
                en: { translation: { errors: { removed: "OLD" } } },
              },
              language: "en",
            },
            () => Effect.never
          )
        )
      );
    })
  );

  it.effect("renders a host override of an empty string as blank copy", () =>
    Effect.gen(function* () {
      const translator = yield* Effect.scoped(followTranslator).pipe(
        Effect.provide(
          makeTranslationLayer(
            {
              customTranslations: {
                en: { translation: { shared: { amount: "" } } },
              },
              language: "en",
            },
            () => Effect.never
          )
        )
      );
      expect(translator().t("shared.amount")).toBe("");
    })
  );
});

const translationKeyPaths = (tree: object, prefix = ""): Array<string> =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? translationKeyPaths(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  );

describe("WidgetTranslation resources", () => {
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
    "starts a standalone translator in $expected for $languages",
    ({ languages, expected }) => {
      browserLanguages(languages);

      expect(standaloneTranslator().language).toBe(expected);
    }
  );

  it.effect("follows the browser when the host sets no language", () =>
    Effect.gen(function* () {
      browserLanguages(["fr-BE", "en"]);
      const translator = yield* Effect.scoped(followTranslator).pipe(
        Effect.provide(makeTranslationLayer({}, () => Effect.succeed({})))
      );
      expect(translator().language).toBe("fr");
    })
  );

  it.effect("prefers the host's language over the browser's", () =>
    Effect.gen(function* () {
      browserLanguages(["fr-FR"]);
      const translator = yield* Effect.scoped(followTranslator).pipe(
        Effect.provide(
          makeTranslationLayer({ language: "en" }, () => Effect.succeed({}))
        )
      );
      expect(translator().language).toBe("en");
    })
  );
});
