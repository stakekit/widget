import type { CreateConnectorFn } from "@wagmi/core";

import { isClosedConnectMessage } from "../../../wallet-cancellation.ts";
import { wagmiConnectResult } from "../wagmi-connect-result.ts";
import { asWalletRejection, isWordedDecline } from "../wallet-decline.ts";

type EvmConnector = ReturnType<CreateConnectorFn>;

/** A signing request the user declined in an EVM wallet. */
export const asEvmRejection = asWalletRejection(isWordedDecline);

/** A connect the user declined, or whose dialog the user closed. */
export const asEvmConnectRejection = asWalletRejection(
  (error) =>
    isWordedDecline(error) ||
    (error.message !== undefined && isClosedConnectMessage(error.message))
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

/** `createConnector`'s connector, reading a declined connect as a rejection. */
export const withConnectDeclines =
  (createConnector: CreateConnectorFn): CreateConnectorFn =>
  (config) => {
    const connector = createConnector(config);
    return {
      ...connector,
      connect: (parameters) => connectEvmWallet(connector, parameters),
    };
  };
