import type { RawTransaction } from "@ledgerhq/wallet-api-core";
import { Effect, Exit, Schema } from "effect";

import type { Network } from "../../../../../domain/network/network";
import { isLedgerLiveNetwork } from "../../../../../domain/wallet/ledger-live-networks";
import { convertCeloLedgerTransaction } from "./celo-ledger-transaction";
import { convertCosmosLedgerTransaction } from "./cosmos-ledger-transaction";
import { convertEvmLedgerTransaction } from "./evm-ledger-transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";
import {
  ledgerLiveCurrencies,
  type SupportedLedgerLiveFamilies,
} from "./ledger-live-currencies";
import { convertNearLedgerTransaction } from "./near-ledger-transaction";
import { convertSolanaLedgerTransaction } from "./solana-ledger-transaction";
import { convertTezosLedgerTransaction } from "./tezos-ledger-transaction";
import { convertTronLedgerTransaction } from "./tron-ledger-transaction";

type PrepareLedgerLiveTransactionParams = {
  readonly family: "borrow" | "yield";
  readonly network: Network;
  /** The transaction's unsigned payload exactly as its API returned it. */
  readonly tx: string;
};

/**
 * Ledger Live cannot sign this payload as one transaction without changing
 * it, so it is refused; preparing it again gives the same answer.
 */
export class LedgerLiveTransactionRefusedError extends Schema.TaggedError<
  LedgerLiveTransactionRefusedError,
  { readonly brand: unique symbol }
>()("LedgerLiveTransactionRefusedError", {
  message: Schema.String,
}) {}

/** A network's converter could not be loaded; loading it again may work. */
export class LedgerLiveConverterLoadError extends Schema.TaggedError<
  LedgerLiveConverterLoadError,
  { readonly brand: unique symbol }
>()("LedgerLiveConverterLoadError", {
  message: Schema.String,
}) {}

export type PrepareLedgerLiveTransaction = (
  params: PrepareLedgerLiveTransactionParams
) => Effect.Effect<
  RawTransaction,
  LedgerLiveConverterLoadError | LedgerLiveTransactionRefusedError
>;

/** A loaded converter is kept; a failed load is forgotten, so Retry loads again. */
const keepLoaded = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isSuccess(exit) ? Infinity : 0;

/**
 * Derives each transaction's Ledger Live Transaction from its own unsigned
 * payload with the converter of its network's Ledger Live family. It refuses
 * a network Ledger Live is not offered on (`isLedgerLiveNetwork`, the same
 * list that admits entry).
 * Borrow runs on EVM networks only, so only the EVM converter serves it.
 *
 * The Polkadot and TON converters pull in heavy libraries (`@polkadot/types`
 * inflates a large network registry; `@ton/core` brings `@ton/crypto` and a
 * Node crypto polyfill). Each is loaded on its network's first transaction
 * and, once loaded, kept for the lifetime of the connector that owns the
 * returned preparer; every other network stays fully synchronous.
 */
export const makePrepareLedgerLiveTransaction: Effect.Effect<PrepareLedgerLiveTransaction> =
  Effect.gen(function* () {
    const loadPolkadotConverter = yield* Effect.cachedWithTTL(
      Effect.tryPromise({
        try: () =>
          import("./polkadot-ledger-transaction").then(
            (module) => module.convertPolkadotLedgerTransaction
          ),
        catch: () =>
          LedgerLiveConverterLoadError.make({
            message: "Could not load Polkadot transaction support",
          }),
      }),
      keepLoaded
    );
    const loadTonConverter = yield* Effect.cachedWithTTL(
      Effect.tryPromise({
        try: () =>
          import("./ton-ledger-transaction").then(
            (module) => module.convertTonLedgerTransaction
          ),
        catch: () =>
          LedgerLiveConverterLoadError.make({
            message: "Could not load TON transaction support",
          }),
      }),
      keepLoaded
    );
    // Every family's converter, found by the network's family in the one
    // registry that also maps its Ledger Live accounts.
    const converters: Record<
      SupportedLedgerLiveFamilies,
      Effect.Effect<
        ConvertToLedgerLiveTransaction,
        LedgerLiveConverterLoadError
      >
    > = {
      celo: Effect.succeed(convertCeloLedgerTransaction),
      cosmos: Effect.succeed(convertCosmosLedgerTransaction),
      ethereum: Effect.succeed(convertEvmLedgerTransaction),
      near: Effect.succeed(convertNearLedgerTransaction),
      polkadot: loadPolkadotConverter,
      solana: Effect.succeed(convertSolanaLedgerTransaction),
      tezos: Effect.succeed(convertTezosLedgerTransaction),
      ton: loadTonConverter,
      tron: Effect.succeed(convertTronLedgerTransaction),
    };

    const convert = (
      converter: ConvertToLedgerLiveTransaction,
      network: Network,
      unsignedTransaction: string
    ) =>
      Effect.fromResult(converter({ network, unsignedTransaction })).pipe(
        Effect.mapError((message) =>
          LedgerLiveTransactionRefusedError.make({ message })
        )
      );

    return ({ family, network, tx }) => {
      // The same list admits a yield in Ledger Live, so both refuse alike.
      if (!isLedgerLiveNetwork(network)) {
        return Effect.fail(
          LedgerLiveTransactionRefusedError.make({
            message: `Ledger Live is not offered on ${network}`,
          })
        );
      }

      const ledgerFamily = ledgerLiveCurrencies[network].family;
      if (family === "borrow" && ledgerFamily !== "ethereum") {
        return Effect.fail(
          LedgerLiveTransactionRefusedError.make({
            message: `Ledger Live does not sign Borrow on ${network}`,
          })
        );
      }

      return converters[ledgerFamily].pipe(
        Effect.flatMap((converter) => convert(converter, network, tx))
      );
    };
  });
