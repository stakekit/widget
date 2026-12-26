import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option, Stream } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";

import { WalletAddress } from "../../src/domain/identity/identifiers.ts";
import {
  queryCacheLayer,
  walletScopeOwnerArgs,
} from "../../src/queries/conventions.ts";
import { PendingExternalRequests } from "../../src/queries/pending-external-requests/pending-external-requests.ts";
import {
  externalRequestsKit,
  firstRead,
  heldAction,
  requestsOwner,
} from "../support/external-requests.ts";

/** The first snapshot a component declaring the query for `address` shows. */
const shown = (address: WalletAddress) =>
  PendingExternalRequests.changes({
    owner: walletScopeOwnerArgs({ address, network: "ethereum" }),
  }).pipe(
    Stream.map(AsyncResult.value),
    Stream.filter(Option.isSome),
    Stream.map(({ value }) => ({
      actions: value.actions.map(({ id }) => id),
      progress: [...value.progress],
    })),
    Stream.runHead,
    Effect.map(Option.getOrThrow)
  );

describe("PendingExternalRequests", () => {
  it.effect("shows the owner's requests and nothing of another owner's", () =>
    Effect.gen(function* () {
      const { layer } = yield* externalRequestsKit({
        actions: () => [heldAction("held")],
        getTransactionStatus: async () => ({ status: "approved" }),
      });
      yield* Effect.gen(function* () {
        yield* firstRead;
        expect(yield* shown(requestsOwner.address)).toEqual({
          actions: ["action-held"],
          progress: [["tx-held", { approved: true }]],
        });
        expect(
          yield* shown(
            WalletAddress.make("0x0000000000000000000000000000000000000002")
          )
        ).toEqual({ actions: [], progress: [] });
      }).pipe(
        Effect.provide(
          PendingExternalRequests.layer.pipe(
            Layer.provideMerge([
              layer,
              queryCacheLayer.pipe(Layer.provide(Reactivity.layer)),
            ])
          )
        )
      );
    })
  );
});
