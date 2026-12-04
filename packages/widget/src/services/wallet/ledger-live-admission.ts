import { Effect } from "effect";

import { WalletIntegrationError } from "./wallet-errors";

/**
 * Whether the hosting Ledger Live is older than the widget supports, asked
 * through the document's Ledger Live client and apart from Wallet Bootstrap:
 * a failing bootstrap neither delays nor skips it. Only a version below the
 * minimum, or one that does not parse, blocks; a Ledger Live that does not
 * answer does not.
 */
export const ledgerLiveUpdateRequired: Effect.Effect<boolean> =
  Effect.tryPromise({
    try: () => import("./internal/adapters/ledger/ledger-live-admission"),
    catch: (cause) =>
      new WalletIntegrationError({
        cause,
        message: "Could not import Ledger Live admission",
        operation: "ledger-admission-import",
      }),
  }).pipe(
    Effect.flatMap((module) => module.ledgerLiveUpdateRequired),
    Effect.catch((cause) =>
      Effect.logWarning("Ledger Live version check unavailable").pipe(
        Effect.annotateLogs({ cause }),
        Effect.as(false)
      )
    )
  );
