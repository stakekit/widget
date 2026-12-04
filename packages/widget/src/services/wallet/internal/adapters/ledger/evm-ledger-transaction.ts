import type { RawEthereumTransaction } from "@ledgerhq/wallet-api-core";
import { Result, Schema } from "effect";

import {
  getProtocolChainIdentity,
  isEvmWalletNetwork,
  type WalletEvmNetwork,
} from "../../../../../domain/wallet/network";
import { decodeWalletPayload } from "../decode-wallet-payload";
import { unsignedEVMTransactionCodec } from "../evm/transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/**
 * Fields of transaction types Ledger Live's `ethereum` family has no field
 * for. The shared codec strips them, so they are read here to refuse rather
 * than silently drop them.
 */
const inexpressibleFields = [
  "accessList",
  "authorizationList",
  "maxFeePerBlobGas",
  "blobVersionedHashes",
  "blobs",
  "sidecars",
] as const;

const InexpressibleField = Schema.optionalKey(Schema.Unknown);

const UnsignedEvmTransactionFromJson = Schema.fromJsonString(
  Schema.Struct({
    ...unsignedEVMTransactionCodec.fields,
    accessList: InexpressibleField,
    authorizationList: InexpressibleField,
    maxFeePerBlobGas: InexpressibleField,
    blobVersionedHashes: InexpressibleField,
    blobs: InexpressibleField,
    sidecars: InexpressibleField,
  })
);

export type UnsignedEvmTransaction = typeof unsignedEVMTransactionCodec.Type;

/** Legacy (0) and EIP-1559 (2): the types Ledger Live builds from its fields. */
const ledgerLiveTransactionTypes: ReadonlyArray<number> = [0, 2];

/**
 * Ledger Live builds these networks' transactions from `gasPrice` and rejects
 * EIP-1559 fee fields, so only a quoted `gasPrice` is forwarded there.
 */
const eip1559FieldsUnsupportedNetworks: ReadonlySet<WalletEvmNetwork> = new Set(
  ["polygon", "optimism", "arbitrum", "avalanche-c", "core"]
);

/**
 * Decodes the Yield API's EVM payload (the JSON of an unsigned EVM
 * transaction) for a network, refusing one built for another chain or one
 * Ledger Live would sign differently.
 */
export const decodeEvmLedgerPayload = ({
  network,
  unsignedTransaction,
}: {
  network: WalletEvmNetwork;
  unsignedTransaction: string;
}): Result.Result<UnsignedEvmTransaction, string> =>
  decodeWalletPayload(UnsignedEvmTransactionFromJson, unsignedTransaction).pipe(
    Result.flatMap((tx) => {
      const expectedChainId = getProtocolChainIdentity(network).chainId;
      if (tx.chainId !== expectedChainId) {
        return Result.fail(
          `EVM payload targets chain ${tx.chainId}, expected ${expectedChainId} for ${network}`
        );
      }

      if (!ledgerLiveTransactionTypes.includes(tx.type)) {
        return Result.fail(`EVM transaction type ${tx.type} is not supported`);
      }

      const present = inexpressibleFields.find((field) => {
        const value: unknown = tx[field];
        return (
          value !== undefined &&
          value !== null &&
          !(Array.isArray(value) && value.length === 0)
        );
      });

      return present === undefined
        ? Result.succeed(tx)
        : Result.fail(`EVM payload has ${present}, which Ledger Live drops`);
    })
  );

/**
 * Maps an EVM payload onto Ledger Live's `ethereum` family: the call itself,
 * the payload's gas limit, and the payload's fees only when it quotes usable
 * ones; otherwise Ledger Live estimates the fees. Ledger Live picks the nonce.
 * Celo accounts are Ledger Live's `celo` family and are refused here.
 */
export const convertEvmLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  network,
  unsignedTransaction,
}) => {
  if (!isEvmWalletNetwork(network) || network === "celo") {
    return Result.fail(`${network} is not a Ledger Live ethereum network`);
  }

  return decodeEvmLedgerPayload({ network, unsignedTransaction }).pipe(
    Result.flatMap((tx) => {
      if (!/^0x(?:[0-9a-f]{2})*$/i.test(tx.data)) {
        return Result.fail("EVM payload data is not hex bytes");
      }

      const transaction: RawEthereumTransaction = {
        family: "ethereum",
        amount: (tx.value ?? 0n).toString(),
        recipient: tx.to,
        data: tx.data.slice(2).toLowerCase(),
        gasLimit: tx.gasLimit.toString(),
      };

      if (
        !eip1559FieldsUnsupportedNetworks.has(network) &&
        tx.maxFeePerGas !== undefined &&
        tx.maxFeePerGas > 0n &&
        tx.maxPriorityFeePerGas !== undefined
      ) {
        transaction.maxFeePerGas = tx.maxFeePerGas.toString();
        transaction.maxPriorityFeePerGas = tx.maxPriorityFeePerGas.toString();
      } else if (tx.gasPrice !== undefined && tx.gasPrice > 0n) {
        transaction.gasPrice = tx.gasPrice.toString();
      }

      return Result.succeed(transaction);
    })
  );
};
