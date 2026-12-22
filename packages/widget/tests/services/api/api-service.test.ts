import { describe, expect, it, vi } from "@effect/vitest";
import { Context, Effect, Layer, Option, Schema, Stream } from "effect";
import * as HttpClientError from "effect/http/HttpClientError";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

import { BorrowFeatureDisabled } from "../../../src/domain/borrow/availability.ts";
import { ActionId as BorrowActionId } from "../../../src/domain/borrow/ids.ts";
import {
  ActionId,
  TransactionHash,
  TransactionId,
  WalletAddress,
  YieldId,
} from "../../../src/domain/identity/identifiers.ts";
import { BorrowApiError } from "../../../src/generated/api/borrow-client.ts";
import { YieldApiError } from "../../../src/generated/api/yield.ts";
import { makeBorrowOperations } from "../../../src/services/api/internal/borrow-operations.ts";
import { makeBorrowResourceSource } from "../../../src/services/api/internal/borrow-resource-source.ts";
import { makeYieldOperations } from "../../../src/services/api/internal/yield-operations.ts";
import { makeYieldResourceSource } from "../../../src/services/api/internal/yield-resource-source.ts";
import { BorrowOperations } from "../../../src/services/api/operations.ts";
import {
  ApiRequestError,
  BorrowResourceSource,
  MissingBorrowApiConfig,
  ResponseDecodeError,
} from "../../../src/services/api/resource-sources.ts";
import {
  confidentialFixture,
  yieldApiActionDtoFixture,
  yieldApiProviderFixture,
  yieldBalanceFixture,
} from "../../fixtures/index.ts";
import { makeTestStakeKitApiLayer } from "../../support/stakekit-api-layer.ts";

const config = {
  apiKey: "test-key",
  baseUrl: "https://api.example.com",
  borrowApiUrl: "https://borrow.example.com",
  yieldsApiUrl: "https://yield.example.com",
};
const borrowActionId = Schema.decodeSync(BorrowActionId)("borrow-action");

const address = Schema.decodeSync(WalletAddress)("0xWallet");
const firstYieldId = Schema.decodeSync(YieldId)("ethereum-eth-native-staking");
const transactionId = Schema.decodeSync(TransactionId)("transaction-1");

describe("application API services", () => {
  it.effect(
    "fails only Borrow capabilities when Borrow configuration is missing",
    () =>
      Effect.gen(function* () {
        const context = yield* Layer.build(
          makeTestStakeKitApiLayer({ ...config, borrowApiUrl: " " })
        ).pipe(Effect.scoped);
        const operations = Context.get(context, BorrowOperations);
        const source = Context.get(context, BorrowResourceSource);

        expect(yield* Effect.flip(source.getIntegrations)).toBeInstanceOf(
          MissingBorrowApiConfig
        );
        expect(
          yield* Effect.flip(operations.getAction(borrowActionId))
        ).toBeInstanceOf(MissingBorrowApiConfig);
      })
  );

  it.effect(
    "maps Borrow action polling through the narrow operation capability",
    () =>
      Effect.gen(function* () {
        const getAction = vi.fn(() => Effect.succeed(null));
        const operations = makeBorrowOperations(
          {
            read: { ActionsControllerGetActionV1: getAction },
            write: {},
          } as never,
          true,
          { present: () => Effect.void } as never
        );

        expect(yield* operations.getAction(borrowActionId)).toBe(null);
        expect(getAction).toHaveBeenCalledWith("borrow-action", undefined);
      })
  );

  it.effect("fails disabled Borrow commands before calling transport", () =>
    Effect.gen(function* () {
      const getAction = vi.fn();
      const operations = makeBorrowOperations(
        {
          read: { ActionsControllerGetActionV1: getAction },
          write: {},
        } as never,
        false,
        { present: () => Effect.void } as never
      );

      expect(
        yield* Effect.flip(operations.getAction(borrowActionId))
      ).toBeInstanceOf(BorrowFeatureDisabled);
      expect(getAction).not.toHaveBeenCalled();
    })
  );

  it.effect(
    "presents a failed hash submission only when it is not in the background",
    () =>
      Effect.gen(function* () {
        const present = vi.fn(() => Effect.void);
        const operations = makeYieldOperations(
          {
            read: {},
            write: {
              TransactionsControllerSubmitTransactionHash: () =>
                Effect.fail(
                  BorrowApiError(
                    "400",
                    undefined,
                    HttpClientResponse.fromWeb(
                      HttpClientRequest.put("https://api.test/submit-hash"),
                      Response.json(
                        { message: "Transaction hash was rejected" },
                        { status: 400 }
                      )
                    )
                  )
                ),
            },
          } as never,
          { present } as never,
          { translators: Stream.empty },
          { observeResponse: () => Effect.void, states: Stream.empty }
        );
        const command = {
          payload: { hash: TransactionHash.make("0xhash") },
          transactionId,
        };

        yield* Effect.flip(
          operations.submitTransactionHashInBackground(command)
        );
        expect(present).not.toHaveBeenCalled();

        yield* Effect.flip(operations.submitTransactionHash(command));
        expect(present).toHaveBeenCalledTimes(1);
      })
  );

  it.effect(
    "presents a failed Borrow action read only when it is not in the background",
    () =>
      Effect.gen(function* () {
        const present = vi.fn(() => Effect.void);
        const operations = makeBorrowOperations(
          {
            read: {
              ActionsControllerGetActionV1: () =>
                Effect.fail(
                  BorrowApiError(
                    "500",
                    undefined,
                    HttpClientResponse.fromWeb(
                      HttpClientRequest.get("https://api.test/v1/actions/1"),
                      new Response(null, { status: 500 })
                    )
                  )
                ),
            },
            write: {},
          } as never,
          true,
          { present } as never
        );

        yield* Effect.flip(
          operations.getAction(borrowActionId, { background: true })
        );
        expect(present).not.toHaveBeenCalled();

        yield* Effect.flip(operations.getAction(borrowActionId));
        expect(present).toHaveBeenCalledTimes(1);
      })
  );

  it.effect(
    "decodes encrypted balances as hidden with zero amounts and their handle",
    () =>
      Effect.gen(function* () {
        const { cShare, cUsdc } = confidentialFixture;
        const handle = `0x${"aa".repeat(32)}`;
        const source = makeYieldResourceSource({
          YieldsControllerGetAggregateBalances: () =>
            Effect.succeed({
              errors: [],
              items: [
                {
                  balances: [
                    {
                      ...yieldBalanceFixture({ token: cUsdc }),
                      amount: "",
                      amountRaw: "",
                      isEncrypted: true,
                      shareAmount: "",
                      shareAmountRaw: handle,
                      shareToken: cShare,
                    },
                  ],
                  yieldId: firstYieldId,
                },
              ],
            }),
        } as never);

        const result = yield* source.getPositions({
          queries: [{ address, network: "ethereum" }],
        });
        const [hidden] = result.items[0]?.balances ?? [];

        expect(hidden).toMatchObject({
          isEncrypted: true,
          shares: { _tag: "Encrypted", handle },
        });
        expect(hidden?.amount.toFixed()).toBe("0");
      })
  );

  it.effect("reads the other positions beside a malformed one", () =>
    Effect.gen(function* () {
      const source = makeYieldResourceSource({
        YieldsControllerGetAggregateBalances: () =>
          Effect.succeed({
            errors: [],
            items: [
              { yieldId: "ethereum-aave-usdc", balances: null },
              { yieldId: firstYieldId, balances: [yieldBalanceFixture()] },
            ],
          }),
      } as never);

      const result = yield* source.getPositions({
        queries: [{ address, network: "ethereum" }],
      });

      expect(result.items.map(({ yieldId }) => yieldId)).toEqual([
        firstYieldId,
      ]);
      expect(result.uncheckedYieldIds).toEqual(["ethereum-aave-usdc"]);
    })
  );

  it.effect(
    "reads a provider page with its paging, leaving out an unreadable provider",
    () =>
      Effect.gen(function* () {
        const ProvidersControllerGetProviders = vi.fn(() =>
          Effect.succeed({
            items: [
              { ...yieldApiProviderFixture({ id: "lido" }), type: "protocol" },
              { id: "broken", type: "protocol" },
            ],
            limit: 100,
            offset: 100,
            total: 102,
          })
        );
        const source = makeYieldResourceSource({
          ProvidersControllerGetProviders,
        } as never);

        const page = yield* source.listProviders({ limit: 100, offset: 100 });

        expect(ProvidersControllerGetProviders).toHaveBeenCalledWith({
          params: { limit: 100, offset: 100 },
        });
        expect(page.items.map((provider) => provider.id)).toEqual(["lido"]);
        expect(page).toMatchObject({ limit: 100, offset: 100, total: 102 });
      })
  );

  it.effect("lists an action of a type the widget does not know", () =>
    Effect.gen(function* () {
      const source = makeYieldResourceSource({
        ActionsControllerGetActions: () =>
          Effect.succeed({
            items: ["WRAP", "ADDED_LATER"].map((type) => ({
              ...yieldApiActionDtoFixture(),
              intent: "manage",
              type,
            })),
            limit: 20,
            offset: 0,
            total: 2,
          }),
      } as never);

      const page = yield* source.listActivity({ address });

      expect(page.items?.map(({ type }) => type)).toEqual(["WRAP", "unknown"]);
    })
  );

  it.effect(
    "reads the tokens of an action the legacy API recorded as their addresses",
    () =>
      Effect.gen(function* () {
        const native = {
          decimals: 18,
          name: "Ethereum",
          network: "ethereum",
          symbol: "ETH",
        };
        const inputToken = {
          address: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
          decimals: 18,
          name: "Dai",
          network: "ethereum",
          symbol: "DAI",
        };
        const recorded = {
          ...yieldApiActionDtoFixture(),
          rawArguments: { amount: "1", inputToken, outputToken: native },
        };
        const source = makeYieldResourceSource({
          ActionsControllerGetAction: () => Effect.succeed(recorded),
          ActionsControllerGetActions: () =>
            Effect.succeed({
              items: [recorded],
              limit: 20,
              offset: 0,
              total: 1,
            }),
        } as never);
        const rawArguments = {
          amount: "1",
          inputToken: inputToken.address,
          outputToken: "0x",
        };

        const page = yield* source.listActivity({ address });
        const action = yield* source.getActivityAction(
          yield* Schema.decodeEffect(ActionId)("legacy-action")
        );

        expect(page.items).toMatchObject([{ rawArguments }]);
        expect(Option.getOrThrow(action)).toMatchObject({ rawArguments });
      })
  );

  const notFound = () =>
    HttpClientResponse.fromWeb(
      HttpClientRequest.get("https://api.test/missing"),
      new Response(null, { status: 404 })
    );
  const undeclaredNotFound = () =>
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.StatusCodeError({
        request: HttpClientRequest.get("https://api.test/missing"),
        response: notFound(),
      }),
    });
  const yieldNotFound = {
    declared: () => YieldApiError("404", undefined, notFound()),
    undeclared: undeclaredNotFound,
  };
  const borrowNotFound = {
    declared: () => BorrowApiError("404", undefined, notFound()),
    undeclared: undeclaredNotFound,
  };

  it.effect.each(
    (["declared", "undeclared"] as const).flatMap((spec) => [
      {
        read: "Yield Activity action",
        spec,
        isAbsent: Effect.gen(function* () {
          const source = makeYieldResourceSource({
            ActionsControllerGetAction: () =>
              Effect.fail(yieldNotFound[spec]()),
          } as never);
          return Option.isNone(
            yield* source.getActivityAction(
              yield* Schema.decodeEffect(ActionId)("missing-action")
            )
          );
        }),
      },
      {
        read: "rewards summary",
        spec,
        isAbsent: makeYieldResourceSource({
          YieldsControllerGetYieldRewardsSummary: () =>
            Effect.fail(yieldNotFound[spec]()),
        } as never)
          .getRewardsSummary({ address, yieldId: firstYieldId })
          .pipe(Effect.map(Option.isNone)),
      },
      {
        read: "Borrow action",
        spec,
        isAbsent: Effect.gen(function* () {
          const source = makeBorrowResourceSource(
            {
              ActionsControllerGetActionV1: () =>
                Effect.fail(borrowNotFound[spec]()),
            } as never,
            true
          );
          return Option.isNone(
            yield* source.getAction(
              yield* Schema.decodeEffect(BorrowActionId)("missing-action")
            )
          );
        }),
      },
    ])
  )("maps a $read 404 to explicit absence when $spec", ({ isAbsent }) =>
    Effect.gen(function* () {
      expect(yield* isAbsent).toBe(true);
    })
  );

  it.effect(
    "maps transport failures independently from response decoding failures",
    () =>
      Effect.gen(function* () {
        const transportFailureSource = makeYieldResourceSource({
          KycControllerGetStatus: () =>
            Effect.fail(
              new HttpClientError.HttpClientError({
                reason: new HttpClientError.TransportError({
                  request: HttpClientRequest.get("https://api.example.test"),
                }),
              })
            ),
        } as never);
        const malformedResponseSource = makeYieldResourceSource({
          KycControllerGetStatus: () =>
            Effect.succeed({ kycStatus: "unexpected" }),
        } as never);

        const requestError = yield* transportFailureSource
          .getKycStatus({ address, yieldId: firstYieldId })
          .pipe(Effect.flip);
        const decodeError = yield* malformedResponseSource
          .getKycStatus({ address, yieldId: firstYieldId })
          .pipe(Effect.flip);

        expect(requestError).toBeInstanceOf(ApiRequestError);
        expect(requestError).toMatchObject({
          failure: { _tag: "Unreachable" },
          operation: "yield-kyc-status",
        });
        expect(decodeError).toBeInstanceOf(ResponseDecodeError);
        expect(decodeError.operation).toBe("yield-kyc-status");
      })
  );

  it.effect(
    "reads the wallet's rewards summary by address and decodes it",
    () =>
      Effect.gen(function* () {
        const window = (amount: string) => ({ amount, amountRaw: "0" });
        const getSummary = vi.fn(() =>
          Effect.succeed({
            yieldId: firstYieldId,
            address,
            token: { decimals: 18, network: "ethereum", symbol: "ETH" },
            last24H: window("0.01"),
            last7D: window("-0.5"),
            last30D: window("1"),
            lastYear: window("2"),
            total: window("3"),
          })
        );
        const source = makeYieldResourceSource({
          YieldsControllerGetYieldRewardsSummary: getSummary,
        } as never);

        const summary = yield* source.getRewardsSummary({
          address,
          yieldId: firstYieldId,
        });

        expect(getSummary).toHaveBeenCalledWith(firstYieldId, {
          params: { address },
        });
        expect(
          Option.map(summary, (value) => value.last7D.amount.toFixed())
        ).toEqual(Option.some("-0.5"));

        const malformed = yield* makeYieldResourceSource({
          YieldsControllerGetYieldRewardsSummary: () =>
            Effect.succeed({ token: { symbol: "ETH" } }),
        } as never)
          .getRewardsSummary({ address, yieldId: firstYieldId })
          .pipe(Effect.flip);

        expect(malformed).toBeInstanceOf(ResponseDecodeError);
        expect(malformed).toMatchObject({ operation: "yield-rewards-summary" });
      })
  );
});
