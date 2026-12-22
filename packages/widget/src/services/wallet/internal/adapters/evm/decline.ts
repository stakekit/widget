import type { CreateConnectorFn } from "@wagmi/core";
import { Predicate } from "effect";

import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { asWalletRejection, isWordedDecline } from "../wallet-decline.ts";

type EvmConnector = ReturnType<CreateConnectorFn>;

/** A signing request the user declined in an EVM wallet. */
export const asEvmRejection = asWalletRejection(isWordedDecline);

/** A connect the user declined, or whose dialog the user closed. */
export const asEvmConnectRejection = asWalletRejection(
  (error) =>
    isWordedDecline(error) ||
    (Predicate.isString(error.message) &&
      /connection request reset|(?:modal|user) closed/i.test(error.message))
);

/** Connects `connector`, reading a decline as EIP-1193's rejection. */
export const connectEvmWallet = (
  connector: Pick<EvmConnector, "connect">,
  parameters: Parameters<EvmConnector["connect"]>[0]
) =>
  connector.connect({ ...parameters, withCapabilities: false }).then(
    ({ accounts, chainId }) =>
      wagmiConnectResult(parameters?.withCapabilities, accounts, chainId),
    (cause: unknown) => {
      throw asEvmConnectRejection(cause);
    }
  );
