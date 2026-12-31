import { Predicate } from "effect";
import { Component } from "effect/ui";

import { opaque } from "../../../shared/effect/held-schema.ts";
import type { WalletShare } from "../model/wallet-share.ts";

/** Held values: service-owned and compared by reference. */
export const WalletShareSchema = opaque(
  "WalletShare",
  (value: unknown): value is WalletShare =>
    Predicate.isObjectOrArray(value) &&
    "ready" in value &&
    "connection" in value &&
    "choices" in value
);

/** The shared key of the wallet scope owner's `WalletShare`. */
export const WalletKey = Component.sharedKey({
  name: "Wallet",
  schema: WalletShareSchema,
});
