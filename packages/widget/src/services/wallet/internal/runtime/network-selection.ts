import { Effect } from "effect";

import type { WalletRoutingId } from "../../../../domain/wallet/network.ts";
import {
  sameWalletCommandIdentity,
  type WalletCommandIdentity,
  walletCommandIdentity,
} from "../../wallet-command-identity.ts";
import { toWagmiChainId } from "../wagmi-seam.ts";
import { canSwitchNetwork } from "./capabilities.ts";
import type { WalletStateRuntime } from "./state.ts";

type NetworkRequest = Readonly<{
  chainId: WalletRoutingId;
  /** The wallet the user chose the network for; the host names none. */
  expected?: WalletCommandIdentity;
}>;

/** A stale or unavailable choice does nothing. */
export const makeSelectNetwork = (state: WalletStateRuntime) =>
  Effect.fn("selectNetwork")(function* ({ chainId, expected }: NetworkRequest) {
    const {
      routing: { actions, state: connection },
    } = yield* state.context;
    const current =
      expected === undefined
        ? connection.status === "connected"
        : sameWalletCommandIdentity(
            expected,
            walletCommandIdentity(connection)
          );
    if (
      !current ||
      !canSwitchNetwork(connection) ||
      !connection.connectorChains.some(({ id }) => id === chainId)
    )
      return;
    yield* actions.switchChain({
      chainId: toWagmiChainId(chainId),
      connector: connection.connector,
    });
  });
