import {
  Cause,
  Context,
  Effect,
  Layer,
  Option,
  Schedule,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect";
import { HttpResponse, http } from "msw";

import { version as widgetVersion } from "../../../package.json";
import { ActionCommand } from "../../../src/domain/earn/action-models.ts";
import {
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import {
  BorrowOperations,
  isActionRefused,
  YieldOperations,
} from "../../../src/services/api/operations.ts";
import {
  BorrowResourceSource,
  LegacyResourceSource,
  YieldResourceSource,
} from "../../../src/services/api/resource-sources.ts";
import { apiLayer } from "../../../src/services/api/runtime.ts";
import type { ApplicationApiIdentity } from "../../../src/services/config/widget-bootstrap-snapshot.ts";
import { RichErrorService } from "../../../src/services/errors/rich-error-service.ts";
import { GeoBlockService } from "../../../src/services/geoblocking.ts";
import { RevealedBalances } from "../../../src/services/zama/revealed-balances.ts";
import { config } from "../../../src/shared/config/widget-defaults.ts";
import { yieldApiActionDtoFixture } from "../../fixtures/index.ts";
import { describe, expect, it } from "../../support/test-extend.ts";
import { bundledTranslationLayer } from "../../support/translation.ts";
import { widgetConfigLayer } from "../../support/widget-config.ts";

const waitForEffectValue = <A, E, R>(
  self: Effect.Effect<A, E, R>,
  predicate: (value: A) => boolean
) =>
  self.pipe(
    Effect.filterOrFail(
      predicate,
      () => new Cause.UnknownError("Effect value is not ready")
    ),
    Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 100 })
  );

const createTestClient = (options: Partial<ApplicationApiIdentity> = {}) =>
  Effect.gen(function* () {
    const config = {
      apiKey: "test-key",
      baseUrl: "https://api.example.com",
      borrowEnabled: true,
      borrowApiUrl: "https://borrow.example.com",
      layout: "dashboard" as const,
      yieldsApiUrl: "https://yield.example.com",
      variant: "default" as const,
      ...options,
    };
    const configLayer = widgetConfigLayer(config);
    const richErrorLayer = RichErrorService.layer;
    const geoBlockLayer = GeoBlockService.layer;
    const clientLayer = apiLayer.pipe(
      Layer.provide(RevealedBalances.layer),
      Layer.provide(geoBlockLayer),
      Layer.provide(richErrorLayer),
      Layer.provide(bundledTranslationLayer),
      Layer.provide(configLayer)
    );
    const context = yield* Layer.build(
      Layer.mergeAll(clientLayer, geoBlockLayer, richErrorLayer)
    ).pipe(Effect.scoped);

    return {
      client: {
        borrowOperations: Context.get(context, BorrowOperations),
        borrowSource: Context.get(context, BorrowResourceSource),
        legacySource: Context.get(context, LegacyResourceSource),
        yieldOperations: Context.get(context, YieldOperations),
        yieldSource: Context.get(context, YieldResourceSource),
      },
      geoBlock: Context.get(context, GeoBlockService),
      richErrors: Context.get(context, RichErrorService),
    };
  });

const normalizeUrl = (url: string) => url.replace(/\/$/, "");

describe("Effect API client", () => {
  it.live("constructs all typed clients with shared headers", ({ worker }) =>
    Effect.gen(function* () {
      const calls: Array<{ headers: Headers; url: string }> = [];
      worker.use(
        http.get("https://api.example.com/v1/tokens", ({ request }) => {
          calls.push({ headers: request.headers, url: request.url });
          return HttpResponse.json([]);
        }),
        http.get("https://yield.example.com/health", ({ request }) => {
          calls.push({ headers: request.headers, url: request.url });
          return HttpResponse.json({
            status: "OK",
            timestamp: "1970-01-01T00:00:00.000Z",
          });
        }),
        http.get(
          "https://borrow.example.com/v1/integrations",
          ({ request }) => {
            calls.push({ headers: request.headers, url: request.url });
            return HttpResponse.json([]);
          }
        )
      );
      const { client } = yield* createTestClient();

      yield* client.legacySource.getTokenOptions({ enter: true });
      yield* client.yieldSource.getHealth;
      yield* client.borrowSource.getIntegrations;

      expect(calls.map((call) => call.url)).toEqual([
        "https://api.example.com/v1/tokens?enter=true",
        "https://yield.example.com/health",
        "https://borrow.example.com/v1/integrations",
      ]);
      expect(
        calls.every((call) => call.headers.get("X-API-KEY") === "test-key")
      ).toBe(true);
      expect(
        calls.every(
          (call) => call.headers.get("X-Yield-Widget-Version") === widgetVersion
        )
      ).toBe(true);
    })
  );

  it.live(
    "keeps resource transports neutral while operations publish rich errors",
    ({ worker }) =>
      Effect.gen(function* () {
        const apiUrl = normalizeUrl(config.env.apiUrl);
        let response: "rich" | "geo" = "rich";
        const richFailure = {
          code: 400,
          details: { code: "TEST" },
          message: "Rich failure",
        };
        worker.use(
          http.get(`${apiUrl}/v1/tokens`, () =>
            response === "rich"
              ? HttpResponse.json(richFailure, { status: 400 })
              : HttpResponse.json(
                  {
                    countryCode: "CA",
                    message: "Access denied",
                    regionCode: "CA-ON",
                    tags: ["staking"],
                    type: "GEO_LOCATION",
                  },
                  { status: 403 }
                )
          ),
          http.post("https://yield.example.com/v1/actions/enter", () =>
            HttpResponse.json(richFailure, { status: 400 })
          ),
          http.get("https://yield.example.com/health", () =>
            HttpResponse.json(richFailure, { status: 400 })
          ),
          http.get("https://borrow.example.com/v1/integrations", () =>
            HttpResponse.json(richFailure, { status: 400 })
          )
        );
        const { client, geoBlock, richErrors } = yield* createTestClient({
          baseUrl: apiUrl,
        });

        try {
          const resourceError = yield* client.legacySource
            .getTokenOptions({ enter: true })
            .pipe(Effect.flip);
          expect(resourceError._tag).toBe("ApiRequestError");
          if (resourceError._tag !== "ApiRequestError") {
            throw resourceError;
          }
          expect(resourceError.richError?.message).toBe("Rich failure");
          expect(yield* Effect.flip(client.yieldSource.getHealth)).toBeTruthy();
          expect(
            yield* Effect.flip(client.borrowSource.getIntegrations)
          ).toBeTruthy();
          expect(yield* SubscriptionRef.get(richErrors.current)).toBeNull();

          const command = yield* Schema.decodeEffect(ActionCommand)({
            address: "0xWallet",
            yieldId: "ethereum-eth-native-staking",
          });
          expect(
            yield* Effect.flip(
              client.yieldOperations.previewAction({
                command,
                intent: "enter",
              })
            )
          ).toBeTruthy();
          yield* waitForEffectValue(
            SubscriptionRef.get(richErrors.current),
            (error) => error?.message === "Rich failure"
          );
          yield* richErrors.reset;

          response = "geo";
          expect(
            yield* Effect.flip(
              client.legacySource.getTokenOptions({ enter: true })
            )
          ).toBeTruthy();
          yield* waitForEffectValue(
            geoBlock.states.pipe(Stream.runHead, Effect.map(Option.getOrThrow)),
            (value) => value !== false && value.countryCode === "CA"
          );
        } finally {
          yield* richErrors.reset;
        }
      })
  );

  const refusal = {
    statusCode: 403,
    timestamp: "2026-01-01T00:00:00.000Z",
    path: "/v1/actions",
  };

  for (const intent of ["enter", "exit", "manage"] as const) {
    it.live(
      `names a refused ${intent} action, whatever the API's sentence says`,
      ({ worker }) =>
        Effect.gen(function* () {
          worker.use(
            http.post(`https://yield.example.com/v1/actions/${intent}`, () =>
              HttpResponse.json(
                { ...refusal, message: "Access denied from US (US-CA)" },
                { status: 403 }
              )
            )
          );
          const { client, richErrors } = yield* createTestClient();
          const target = {
            address: WalletAddress.make("0xWallet"),
            yieldId: YieldId.make("ethereum-eth-native-staking"),
          };

          const error = yield* Effect.flip(
            client.yieldOperations.previewAction(
              intent === "manage"
                ? {
                    intent,
                    command: {
                      ...target,
                      action: "CLAIM_REWARDS",
                      passthrough: "claim",
                    },
                  }
                : { intent, command: target }
            )
          );

          expect(isActionRefused(error)).toBe(true);
          expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
            message: "ActionRefusedError",
          });
        })
    );
  }

  it.live("names a refused action without a readable body", ({ worker }) =>
    Effect.gen(function* () {
      worker.use(
        http.post("https://yield.example.com/v1/actions/enter", () =>
          HttpResponse.text("<html>Forbidden</html>", { status: 403 })
        )
      );
      const { client, richErrors } = yield* createTestClient();

      const error = yield* Effect.flip(
        client.yieldOperations.previewAction({
          intent: "enter",
          command: {
            address: WalletAddress.make("0xWallet"),
            yieldId: YieldId.make("ethereum-eth-native-staking"),
          },
        })
      );

      expect(isActionRefused(error)).toBe(true);
      expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
        message: "ActionRefusedError",
      });
    })
  );

  it.live(
    "leaves the first region block to its notice, and explains later ones",
    ({ worker }) =>
      Effect.gen(function* () {
        worker.use(
          http.post("https://yield.example.com/v1/actions/enter", () =>
            HttpResponse.json(
              {
                countryCode: "US",
                message: "Access denied",
                regionCode: "US-CA",
                tags: [],
                type: "GEO_LOCATION",
              },
              { status: 403 }
            )
          )
        );
        const { client, richErrors } = yield* createTestClient();
        const refused = Effect.flip(
          client.yieldOperations.previewAction({
            intent: "enter",
            command: {
              address: WalletAddress.make("0xWallet"),
              yieldId: YieldId.make("ethereum-eth-native-staking"),
            },
          })
        );

        expect(isActionRefused(yield* refused)).toBe(true);
        expect(yield* SubscriptionRef.get(richErrors.current)).toBeNull();

        expect(isActionRefused(yield* refused)).toBe(true);
        expect(yield* SubscriptionRef.get(richErrors.current)).toEqual({
          message: "ActionRefusedError",
        });
      })
  );

  it.live(
    "keeps the own rich error of an action it refuses for good",
    ({ worker }) =>
      Effect.gen(function* () {
        const body = { ...refusal, message: "UnauthorizedError" };
        worker.use(
          http.post("https://yield.example.com/v1/actions/enter", () =>
            HttpResponse.json(body, { status: 403 })
          )
        );
        const { client, richErrors } = yield* createTestClient();

        const error = yield* Effect.flip(
          client.yieldOperations.previewAction({
            intent: "enter",
            command: {
              address: WalletAddress.make("0xWallet"),
              yieldId: YieldId.make("ethereum-eth-native-staking"),
            },
          })
        );

        expect(isActionRefused(error)).toBe(true);
        expect(yield* SubscriptionRef.get(richErrors.current)).toEqual(body);
      })
  );

  it.live(
    "lets geoblocking and unexpected-status observers see the same JSON",
    ({ worker }) =>
      Effect.gen(function* () {
        const limit = 1001;
        worker.use(
          http.get("https://api.example.com/v1/tokens", () =>
            HttpResponse.text(
              `{"countryCode":"CA","limit":${limit},"message":"Access denied","regionCode":"CA-ON","tags":["staking"],"type":"GEO_LOCATION"}`,
              { headers: { "Content-Type": "application/json" }, status: 403 }
            )
          ),
          http.get("https://yield.example.com/health", () =>
            HttpResponse.text(`{"limit":${limit}}`, {
              headers: { "Content-Type": "application/json" },
              status: 418,
            })
          )
        );
        const { client, geoBlock } = yield* createTestClient();
        const unexpected = yield* client.yieldSource.getHealth.pipe(
          Effect.flip
        );

        expect(
          yield* Effect.flip(
            client.legacySource.getTokenOptions({ enter: true })
          )
        ).toBeTruthy();
        yield* waitForEffectValue(
          geoBlock.states.pipe(Stream.runHead, Effect.map(Option.getOrThrow)),
          (value) => value !== false && value.countryCode === "CA"
        );
        expect(unexpected._tag).toBe("ApiRequestError");
        if (unexpected._tag !== "ApiRequestError") {
          throw unexpected;
        }
        expect(
          String((unexpected.cause as { message?: string }).message)
        ).toContain(String(limit));
      })
  );

  it.live(
    "decodes a quoted Action amount that cannot pass through JavaScript number",
    ({ worker }) =>
      Effect.gen(function* () {
        const amount = "1.000000000000000001";
        const amountRaw = "1000000000000000001";
        worker.use(
          http.post("https://yield.example.com/v1/actions/enter", () =>
            HttpResponse.text(
              JSON.stringify(
                yieldApiActionDtoFixture({
                  amount,
                  amountRaw,
                  amountUsd: "1",
                })
              ),
              { headers: { "Content-Type": "application/json" }, status: 201 }
            )
          )
        );
        const { client } = yield* createTestClient();
        const command = yield* Schema.decodeEffect(ActionCommand)({
          address: "0x1234567890123456789012345678901234567890",
          arguments: { amount },
          yieldId: "ethereum-eth-native-staking",
        });
        const action = yield* client.yieldOperations.previewAction({
          command,
          intent: "enter",
        });

        expect(action.amount?.toFixed()).toBe(amount);
        expect(action.amountRaw).toBe(BigInt(amountRaw));
      })
  );
});
