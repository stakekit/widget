import { Effect } from "effect";

import { isSupportedLedgerLiveVersion } from "../../../../../domain/wallet/ledger-live-version";
import { WalletIntegrationError } from "../../../wallet-errors";
import { ledgerLiveClient } from "./ledger-live-client";

/**
 * Whether the hosting Ledger Live is too old for the widget, from the
 * version `readVersion` asks it for. Only a version reported below the
 * minimum, or one that does not parse, blocks. A failed ask is retried once;
 * if it still fails the widget is not blocked.
 */
export const checkLedgerLiveUpdateRequired = <E>(
  readVersion: Effect.Effect<string, E>
): Effect.Effect<boolean> =>
  readVersion.pipe(
    Effect.retry({ times: 1 }),
    Effect.map((version) => !isSupportedLedgerLiveVersion(version)),
    Effect.catch((cause) =>
      Effect.logWarning("Ledger Live version unavailable").pipe(
        Effect.annotateLogs({ cause }),
        Effect.as(false)
      )
    )
  );

/**
 * The version of the hosting Ledger Live, as `wallet.info` reports it. It
 * needs only the document's Ledger Live client, so it runs apart from, and
 * whatever becomes of, Wallet Bootstrap.
 */
const readLedgerLiveVersion = Effect.tryPromise({
  try: () => ledgerLiveClient().wallet.info(),
  catch: (cause) =>
    new WalletIntegrationError({
      cause,
      message: "could not get Ledger Live info",
      operation: "ledger-wallet-info",
    }),
}).pipe(
  Effect.timeout("5 seconds"),
  Effect.map((info) => info.wallet.version)
);

export const ledgerLiveUpdateRequired = checkLedgerLiveUpdateRequired(
  readLedgerLiveVersion
);
