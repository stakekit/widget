import { Effect } from "effect";

import type { WalletRoutingId } from "../../../../domain/wallet/network.ts";
import { makeScopedSerialOperations } from "../../../../shared/effect/scoped-serial-operations.ts";
import { TrackingService } from "../../../tracking/tracking-service.ts";
import { trackEventDetail } from "../../../tracking/types.ts";
import {
  sameWalletCommandIdentity,
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "../../wallet-command-identity.ts";
import { toWagmiChainId } from "../wagmi-seam.ts";
import { canSwitchNetwork } from "./capabilities.ts";
import { routeWalletLedgerAccountRequest } from "./router.ts";
import type { WalletStateRuntime } from "./state.ts";

type NetworkRequest =
  | { readonly intent: "Host"; readonly chainId: number }
  | {
      readonly intent: "Picker" | "Recovery";
      readonly chainId: WalletRoutingId;
      readonly expected: WalletCommandIdentity;
    };

export const makeNetworkSelection = Effect.fn("makeNetworkSelection")(
  function* (state: WalletStateRuntime) {
    const tracking = yield* TrackingService;
    const accounts = yield* makeScopedSerialOperations();

    // A placeholder requests an account on its own network. A picker can
    // request one on another network. Neither owns the header dialog.
    const requestAccount = Effect.fn("requestAccount")(function* (
      expected: WalletCommandIdentity,
      chainId?: WalletRoutingId
    ) {
      yield* tracking.trackEvent(
        trackEventDetail("Add ledger account clicked")
      );
      return yield* accounts.run(
        Effect.gen(function* () {
          const {
            routing,
            state: { connection, ledger },
          } = yield* state.context;
          if (
            connection.status !== "connected" ||
            !sameWalletCommandIdentity(
              expected,
              walletCommandIdentity(connection)
            )
          )
            return false;
          const target =
            chainId === undefined
              ? connection.chain
              : ledger.disabledChains.find(({ id }) => id === chainId);
          if (
            !target ||
            (chainId === undefined &&
              !connection.isLedgerLiveAccountPlaceholder)
          )
            return false;
          const outcome = yield* routeWalletLedgerAccountRequest(
            routing,
            target
          );
          if (outcome._tag !== "Added") return false;
          // Adding an account can change the address as well as the network.
          const after = (yield* state.context).state.connection;
          return (
            after.status === "connected" &&
            after.connector.uid === expected.connectorUid &&
            after.chain.id === target.id
          );
        })
      );
    });

    return {
      addAccount: (expected: WalletCommandIdentity) =>
        requestAccount(expected).pipe(Effect.asVoid),
      /** Only a picker may add an account. Host requests and direct recovery
       * always switch, including when the connector also lists Ledger networks
       * without accounts. A stale or unavailable choice does nothing. */
      selectNetwork: Effect.fn("selectNetwork")(function* (
        input: NetworkRequest
      ) {
        const {
          routing,
          state: { connection, ledger },
        } = yield* state.context;
        if (input.intent === "Host") {
          if (connection.status !== "connected") return false;
        } else {
          if (
            !sameWalletCommandIdentity(
              input.expected,
              walletCommandIdentity(connection)
            )
          )
            return false;
          if (
            input.intent === "Picker" &&
            ledger.disabledChains.some(({ id }) => id === input.chainId)
          ) {
            if (connection.status !== "connected") return false;
            return yield* requestAccount(input.expected, input.chainId);
          }
        }
        if (
          !canSwitchNetwork(connection) ||
          !connection.connectorChains.some(({ id }) => id === input.chainId)
        )
          return false;
        yield* routing.actions.switchChain({
          chainId: toWagmiChainId(input.chainId),
          connector: connection.connector,
        });
        if (input.intent === "Host") return true;
        const after = walletCommandIdentity(
          (yield* state.context).state.connection
        );
        return (
          after.status === "connected" &&
          after.address === input.expected.address &&
          after.connectorUid === input.expected.connectorUid
        );
      }),
    } as const;
  }
);
