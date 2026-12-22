import { describe, expect, it } from "@effect/vitest";
import { Effect, Logger, Schema } from "effect";

import { Action } from "../../../src/domain/borrow/action.ts";
import { Integration } from "../../../src/domain/borrow/integration.ts";
import {
  BorrowIntegrationPositionsResponse,
  BorrowIntegrationsResponse,
  BorrowMarketsResponse,
} from "../../../src/domain/borrow/responses.ts";
import {
  borrowWalletAddress,
  makeBorrowAccountSnapshotDto,
  makeBorrowIntegrationDto,
  makeBorrowMarketDto,
  makeBorrowSupplyBalanceDto,
} from "../../fixtures/borrow.ts";

// Wire payloads carry fields the domain schemas do not read.
const integration = {
  ...makeBorrowIntegrationDto(),
  providerId: "aave",
  actions: [],
};

const market = { ...makeBorrowMarketDto(), feeWrapperAddress: null };

const supplyBalance = makeBorrowSupplyBalanceDto();

const accountPosition = makeBorrowAccountSnapshotDto({
  debtBalances: [],
  netApy: "0.02",
  netWorthUsd: "1000",
  supplyBalances: [supplyBalance],
  totalBorrowedUsd: "0",
  totalCollateralUsd: "1000",
  totalSuppliedUsd: "1000",
});

const transaction = {
  address: borrowWalletAddress,
  chainId: "1",
  id: "transaction-1",
  network: "ethereum",
  status: "CREATED",
  type: "BORROW",
} as const;

const action = {
  id: "action-1",
  integrationId: integration.id,
  action: "borrow",
  address: borrowWalletAddress,
  status: "CREATED",
  transactions: [transaction],
  hasNextStep: false,
  currentStep: 1,
  totalSteps: 1,
  createdAt: "2026-07-10T12:00:00.000Z",
} as const;

const decode = <S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
  input: unknown
) =>
  Schema.decodeUnknownEffect(schema)(input).pipe(
    Effect.provide(Logger.layer([]))
  );

describe("Borrow API boundary policies", () => {
  it.effect("omits an invalid integration while retaining valid siblings", () =>
    Effect.gen(function* () {
      const result = yield* decode(BorrowIntegrationsResponse, [
        integration,
        { ...integration, id: "invalid-integration", name: 1 },
      ]);

      expect(result.map((item) => item.id)).toEqual([integration.id]);
    })
  );

  it.effect(
    "keeps an integration whose advertised actions or networks are unknown",
    () =>
      Effect.gen(function* () {
        const result = yield* decode(BorrowIntegrationsResponse, [
          {
            ...integration,
            networks: ["ethereum", "network-added-later"],
            actions: [{ id: "action-added-later", label: "New", schema: {} }],
          },
        ]);

        expect(result.map((item) => item.networks)).toEqual([["ethereum"]]);
      })
  );

  it.effect("omits a complete market when a nested token fails", () =>
    Effect.gen(function* () {
      const result = yield* decode(BorrowMarketsResponse, {
        items: [
          market,
          {
            ...market,
            id: "invalid-market",
            loanToken: { ...market.loanToken, decimals: "6" },
          },
        ],
        limit: 100,
        offset: 0,
        total: 2,
      });

      expect(result.items?.items.map((item) => item.id)).toEqual([market.id]);
      // The API still lists it, so it isn't a closed market.
      expect(result.items?.rejected).toEqual(["invalid-market"]);
      // Pagination reads `total` to fetch the remaining pages.
      expect(result.total).toBe(2);
    })
  );

  it.effect("omits an invalid complete position entry", () =>
    Effect.gen(function* () {
      const decodedIntegration =
        yield* Schema.decodeEffect(Integration)(integration);
      const result = yield* decode(BorrowIntegrationPositionsResponse, [
        { integration: decodedIntegration, position: accountPosition },
        {
          integration: decodedIntegration,
          position: { ...accountPosition, address: "invalid-address" },
        },
      ]);

      expect(result).toHaveLength(1);
    })
  );

  it.effect(
    "keeps a position and drops only pending actions the widget cannot run",
    () =>
      Effect.gen(function* () {
        const decodedIntegration =
          yield* Schema.decodeEffect(Integration)(integration);
        const withdraw = {
          type: "withdraw",
          label: "Withdraw",
          args: {
            amountRaw: "1",
            tokenAddress: supplyBalance.tokenAddress,
            marketId: market.id,
          },
        };
        const result = yield* decode(BorrowIntegrationPositionsResponse, [
          {
            integration: decodedIntegration,
            position: {
              ...accountPosition,
              supplyBalances: [
                {
                  ...supplyBalance,
                  pendingActions: [
                    withdraw,
                    { ...withdraw, type: "supply", label: "Supply" },
                    { ...withdraw, type: "action-added-later", label: "New" },
                  ],
                },
              ],
            },
          },
        ]);

        expect(
          result[0]?.position.supplyBalances[0]?.pendingActions.map(
            ({ type }) => type
          )
        ).toEqual(["withdraw"]);
      })
  );

  it.effect(
    "rejects the complete position instead of salvaging valid balance siblings",
    () =>
      Effect.gen(function* () {
        const decodedIntegration =
          yield* Schema.decodeEffect(Integration)(integration);
        const result = yield* decode(BorrowIntegrationPositionsResponse, [
          {
            integration: decodedIntegration,
            position: {
              ...accountPosition,
              supplyBalances: [
                supplyBalance,
                { ...supplyBalance, tokenSymbol: "INVALID", balance: "NaN" },
              ],
            },
          },
        ]);

        expect(result).toEqual([]);
      })
  );

  it.effect(
    "keeps an action whose transactions unwrap or have a type added later",
    () =>
      Effect.gen(function* () {
        const result = yield* decode(Action, {
          ...action,
          action: "withdraw",
          transactions: [
            { ...transaction, id: "withdraw-1", type: "WITHDRAW" },
            { ...transaction, id: "unwrap-1", type: "UNWRAP" },
            { ...transaction, id: "later-1", type: "TYPE_ADDED_LATER" },
          ],
        });

        expect(result.transactions.map(({ id, type }) => [id, type])).toEqual([
          ["withdraw-1", "WITHDRAW"],
          ["unwrap-1", "UNWRAP"],
          ["later-1", "unknown"],
        ]);
      })
  );

  it.effect("strictly rejects malformed single actions", () =>
    Effect.gen(function* () {
      const failure = yield* Effect.flip(
        decode(Action, { ...action, currentStep: "1" })
      );
      expect(() => {
        throw failure;
      }).toThrow();
    })
  );

  it.effect(
    "strictly rejects an action containing a malformed transaction",
    () =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          decode(Action, {
            ...action,
            transactions: [{ ...transaction, chainId: "not-a-number" }],
          })
        );
        expect(() => {
          throw failure;
        }).toThrow();
      })
  );
});

describe("Borrow schemas decode only the fields the widget reads", () => {
  const UNKNOWN = "value-added-after-generation";

  it.effect(
    "decodes integrations and markets whose unread fields are missing, renamed, or unknown",
    () =>
      Effect.gen(function* () {
        const { providerId: _providerId, ...unreadIntegration } = integration;
        const { feeWrapperAddress: _feeWrapperAddress, ...unreadMarket } =
          market;
        const integrations = yield* decode(BorrowIntegrationsResponse, [
          { ...unreadIntegration, provider_id: "aave", actions: [UNKNOWN] },
        ]);
        const markets = yield* decode(BorrowMarketsResponse, {
          items: [
            { ...unreadMarket, fee_wrapper_address: borrowWalletAddress },
          ],
          limit: 100,
          offset: 0,
          total: 1,
        });

        expect(integrations.map((item) => item.id)).toEqual([integration.id]);
        expect(integrations[0]).not.toHaveProperty("actions");
        expect(markets.items?.items.map((item) => item.id)).toEqual([
          market.id,
        ]);
      })
  );

  it.effect(
    "decodes actions whose unread fields are missing, renamed, or unknown",
    () =>
      Effect.gen(function* () {
        const { createdAt: _createdAt, ...unreadAction } = action;
        const result = yield* decode(Action, {
          ...unreadAction,
          created_at: action.createdAt,
          metadata: {
            currentHealthFactor: null,
            predictedHealthFactor: null,
            currentLtv: "0",
            predictedLtv: "0.4",
            liquidationThreshold: "0.85",
            predictedTotalSupplyUsd: "1000",
            predictedTotalDebtUsd: "400",
            feeBps: UNKNOWN,
            originationFeeBps: UNKNOWN,
          },
        });

        expect(result.id).toBe(action.id);
        expect(result.metadata?.predictedLtv.toFixed()).toBe("0.4");
        expect(result.metadata).not.toHaveProperty("feeBps");
      })
  );
});
