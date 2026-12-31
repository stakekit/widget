import { Effect } from "effect";

import { WalletIntegrationError } from "../../../wallet-errors.ts";

export const getConfig = Effect.tryPromise({
  try: () =>
    import("./safe-connector.ts").then((module) => module.safeConnector()),
  catch: (cause) =>
    new WalletIntegrationError({
      cause,
      message: "Could not get safe config",
      operation: "safe-config",
    }),
});
