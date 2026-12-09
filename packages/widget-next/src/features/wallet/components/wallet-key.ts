import { Schema } from "effect";
import { Component } from "effect/ui";

import type { WalletShare } from "../model/wallet-share.ts";

/** Held values: service-owned and compared by reference. */
export const WalletShareSchema = Schema.declare(
  (value: unknown): value is WalletShare =>
    typeof value === "object" &&
    value !== null &&
    "ready" in value &&
    "connection" in value &&
    "ledger" in value
);

/** The shared key of the wallet scope owner's `WalletShare`. */
export const WalletKey = Component.sharedKey({
  name: "Wallet",
  schema: WalletShareSchema,
});
