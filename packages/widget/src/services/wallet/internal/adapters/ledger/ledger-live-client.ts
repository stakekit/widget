import {
  WalletAPIClient,
  WindowMessageTransport,
} from "@ledgerhq/wallet-api-client";

let client: WalletAPIClient | undefined;

/**
 * The document's one Ledger Live client, created on first use and kept for
 * the document's lifetime (one Widget Instance per document). Every client on
 * a window receives every response, and a client throws on a response to a
 * request it did not send, so the version check and the connector share it.
 */
export const ledgerLiveClient = (): WalletAPIClient => {
  if (!client) {
    const transport = new WindowMessageTransport();
    transport.connect();
    client = new WalletAPIClient(transport);
  }
  return client;
};
