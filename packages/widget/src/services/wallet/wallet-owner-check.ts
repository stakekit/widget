import { Effect } from "effect";

import {
  sameWalletScopeOwner,
  type WalletScopeOwner,
} from "../../domain/wallet/wallet-scope.ts";
import { WalletOwnerMismatchError } from "./wallet-errors.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

/** The connected account, once it is the owner a signing command is for. */
export const requireWalletOwner = Effect.fnUntraced(function* (
  operation: WalletOwnerMismatchError["operation"],
  connection: NormalizedWalletState,
  expectedOwner: WalletScopeOwner
): Effect.fn.Return<WalletScopeOwner, WalletOwnerMismatchError> {
  const refuse = (reason: WalletOwnerMismatchError["reason"]) =>
    new WalletOwnerMismatchError({ operation, reason });
  if (connection.status !== "connected") return yield* refuse("disconnected");
  if (connection.network !== expectedOwner.network) {
    return yield* refuse("network-changed");
  }
  if (!sameWalletScopeOwner(connection, expectedOwner)) {
    return yield* refuse("account-changed");
  }
  const { address, network } = connection;
  return { address, network };
});
