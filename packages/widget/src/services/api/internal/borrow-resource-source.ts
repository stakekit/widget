import { Effect } from "effect";

import { BorrowAccountSnapshot } from "../../../domain/borrow/borrow-account-snapshot.ts";
import type { ActionId, IntegrationId } from "../../../domain/borrow/ids.ts";
import type { BorrowMarketsScope } from "../../../domain/borrow/market.ts";
import type { BorrowNetwork } from "../../../domain/borrow/network.ts";
import {
  BorrowActionsPage,
  BorrowActivityAction,
  BorrowIntegrationsResponse,
  BorrowMarketsResponse,
} from "../../../domain/borrow/responses.ts";
import { logDecodeRejection } from "../../../domain/decoding/decode-diagnostics.ts";
import type { WalletAddress } from "../../../domain/identity/identifiers.ts";
import type * as BorrowApi from "../../../generated/api/borrow-client.ts";
import type { BorrowActionsRequest } from "../resource-sources.ts";
import {
  decodeApiResponse,
  decodeOptionalApiResponse,
} from "./api-operation.ts";
import { requireBorrowTransport } from "./borrow-transport.ts";

export const makeBorrowResourceSource = (
  borrow: BorrowApi.BorrowApi | null,
  borrowEnabled: boolean
) => {
  const requireTransport = Effect.fn("BorrowResourceSource.requireTransport")(
    function* () {
      return yield* requireBorrowTransport(borrow, borrowEnabled);
    }
  );

  const getIntegrations = Effect.gen(function* () {
    const client = yield* requireTransport();
    return yield* client
      .IntegrationsControllerGetIntegrationsV1(undefined)
      .pipe(
        decodeApiResponse("borrow-integrations", BorrowIntegrationsResponse)
      );
  }).pipe(Effect.withSpan("BorrowResourceSource.getIntegrations"));

  const getMarkets = Effect.fn("BorrowResourceSource.getMarkets")(
    function* (request: {
      readonly limit: number;
      readonly network: BorrowNetwork;
      readonly offset: number;
      readonly scope: BorrowMarketsScope;
    }) {
      const client = yield* requireTransport();
      return yield* client
        .MarketsControllerGetMarketsV1({ params: request })
        .pipe(decodeApiResponse("borrow-markets", BorrowMarketsResponse));
    }
  );

  const getPositionData = Effect.fn("BorrowResourceSource.getPositionData")(
    function* (request: {
      readonly address: WalletAddress;
      readonly integrationId: IntegrationId;
      readonly network: BorrowNetwork;
    }) {
      const client = yield* requireTransport();
      return yield* client
        .PositionsControllerGetPositionsV1({ params: request })
        .pipe(
          decodeApiResponse("borrow-positions", BorrowAccountSnapshot),
          Effect.tapErrorTag("ResponseDecodeError", ({ issue, operation }) =>
            logDecodeRejection({
              operation,
              location: request.integrationId,
              issue,
            })
          )
        );
    }
  );

  const getAction = Effect.fn("BorrowResourceSource.getAction")(function* (
    actionId: ActionId
  ) {
    const client = yield* requireTransport();
    return yield* client
      .ActionsControllerGetActionV1(actionId, undefined)
      .pipe(
        decodeOptionalApiResponse(
          "borrow-activity-action",
          BorrowActivityAction
        )
      );
  });

  const listActions = Effect.fn("BorrowResourceSource.listActions")(function* (
    request: BorrowActionsRequest
  ) {
    const client = yield* requireTransport();
    return yield* client
      .ActionsControllerGetActionsV1({ params: request })
      .pipe(decodeApiResponse("borrow-actions", BorrowActionsPage));
  });

  return {
    getAction,
    getIntegrations,
    getMarkets,
    getPositionData,
    listActions,
  } as const;
};
