import { describe, expect, it, vi } from "@effect/vitest";
import type { Account } from "@ledgerhq/wallet-api-client";
import type { RawTransaction } from "@ledgerhq/wallet-api-core";
import { Effect } from "effect";
import type { Connector } from "wagmi";

import { makeLedgerWalletDriver } from "../../../src/services/wallet/internal/adapters/ledger/driver";
import {
  LedgerLiveConverterLoadError,
  LedgerLiveTransactionRefusedError,
  type PrepareLedgerLiveTransaction,
} from "../../../src/services/wallet/internal/adapters/ledger/prepare-ledger-live-transaction";
import type { WalletSignTransactionInput } from "../../../src/services/wallet/wallet-transactions";

const account = { id: "ledger-account" } as Account;
type YieldTransactionInput = Extract<
  WalletSignTransactionInput,
  { readonly family: "yield" }
>;

const yieldInput = (yieldId: string): YieldTransactionInput => ({
  family: "yield",
  network: "ethereum",
  tx: "{}",
  txMeta: { yieldId } as YieldTransactionInput["txMeta"],
});

const makeConnector = () => {
  const prepareTransaction = vi.fn<PrepareLedgerLiveTransaction>(() =>
    Effect.succeed({} as RawTransaction)
  );
  const deserializeTransaction = vi.fn(() => ({ family: "ethereum" }));
  const signAndBroadcast = vi.fn(async () => "0xledger-hash");
  const connector = {
    id: "ledgerLive",
    prepareTransaction,
    deserializeTransaction,
    walletApiClient: { transaction: { signAndBroadcast } },
  } as unknown as Connector;

  return {
    connector,
    deserializeTransaction,
    prepareTransaction,
    signAndBroadcast,
  };
};

const sign = (
  ledger: { readonly connector: Connector },
  input: WalletSignTransactionInput
) =>
  makeLedgerWalletDriver({
    connector: ledger.connector,
    currentAccountId: account.id,
  }).signTransaction(input);

/** An error as Ledger Live's Wallet API client rejects it: name kept. */
const ledgerLiveError = (name: string) =>
  Object.assign(new Error("device refused"), { name });

describe("Ledger wallet driver", () => {
  it.effect(
    "prepares from the payload alone and signs with the yield's Ledger app",
    () =>
      Effect.gen(function* () {
        const ledger = makeConnector();
        const input = yieldInput("ethereum-eth-lido-staking");

        expect(yield* sign(ledger, input)).toEqual({
          broadcasted: true,
          signedTx: "0xledger-hash",
        });
        expect(ledger.prepareTransaction).toHaveBeenCalledWith({
          family: "yield",
          network: "ethereum",
          tx: "{}",
        });
        expect(ledger.deserializeTransaction).toHaveBeenCalledTimes(1);
        expect(ledger.signAndBroadcast).toHaveBeenCalledWith(
          account.id,
          expect.anything(),
          { hwAppId: "Lido" }
        );
      })
  );

  it.effect("keeps the backend's lowercase figment app id verbatim", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();

      yield* sign(ledger, yieldInput("ethereum-eth-figment-staking"));

      expect(ledger.signAndBroadcast).toHaveBeenCalledWith(
        account.id,
        expect.anything(),
        { hwAppId: "figment" }
      );
    })
  );

  it.effect("signs with the network's app when the yield has none", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();

      yield* sign(ledger, yieldInput("cosmos-atom-native-staking"));

      expect(ledger.signAndBroadcast).toHaveBeenCalledWith(
        account.id,
        expect.anything(),
        undefined
      );
    })
  );

  it.effect("requires a selected account before preparing", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();
      const failure = yield* Effect.flip(
        makeLedgerWalletDriver({
          connector: ledger.connector,
          currentAccountId: undefined,
        }).signTransaction(yieldInput("ethereum-eth-lido-staking"))
      );

      expect(failure._tag).toBe("WalletCapabilityUnavailableError");
      expect(ledger.prepareTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect(
    "reports a refused payload as unsupported, without asking Ledger Live",
    () =>
      Effect.gen(function* () {
        const ledger = makeConnector();
        ledger.prepareTransaction.mockReturnValue(
          Effect.fail(
            LedgerLiveTransactionRefusedError.make({ message: "unknown call" })
          )
        );

        const failure = yield* Effect.flip(
          sign(ledger, yieldInput("ethereum-eth-lido-staking"))
        );

        expect(failure._tag).toBe("WalletTransactionUnsupportedError");
        expect(ledger.signAndBroadcast).not.toHaveBeenCalled();
      })
  );

  it.effect("reports a converter that failed to load as retryable", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();
      ledger.prepareTransaction.mockReturnValue(
        Effect.fail(LedgerLiveConverterLoadError.make({ message: "offline" }))
      );

      const failure = yield* Effect.flip(
        sign(ledger, yieldInput("polkadot-dot-validator-staking"))
      );

      expect(failure._tag).toBe("WalletDecodeError");
    })
  );

  it.effect.each([
    ["EthAppPleaseEnableContractData", "Ethereum"],
    ["CeloAppPleaseEnableContractData", "Celo"],
    ["SolAppPleaseEnableContractData", "Solana"],
  ] as const)("names the %s app whose blind signing is off", ([name, app]) =>
    Effect.gen(function* () {
      const ledger = makeConnector();
      ledger.signAndBroadcast.mockRejectedValue(ledgerLiveError(name));

      const failure = yield* Effect.flip(
        sign(ledger, yieldInput("ethereum-eth-lido-staking"))
      );

      expect(failure).toMatchObject({
        _tag: "WalletBlindSigningDisabledError",
        app,
      });
    })
  );

  // Ledger Live 4.24's Solana signer (hw-app-solana `throwOnFailure`) throws
  // a plain Error for BLIND_SIGNATURE_REQUIRED, which the Wallet API forwards.
  it.effect("names the Solana app from its legacy blind-signing message", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();
      ledger.signAndBroadcast.mockRejectedValue(
        new Error(
          "Missing a parameter. Try enabling blind signature in the app"
        )
      );

      const failure = yield* Effect.flip(
        sign(ledger, yieldInput("solana-sol-native-multivalidator-staking"))
      );

      expect(failure).toMatchObject({
        _tag: "WalletBlindSigningDisabledError",
        app: "Solana",
      });
    })
  );

  it.effect("keeps any other Ledger Live rejection a broadcast failure", () =>
    Effect.gen(function* () {
      const ledger = makeConnector();
      ledger.signAndBroadcast.mockRejectedValue(
        ledgerLiveError("TransportStatusError")
      );

      const failure = yield* Effect.flip(
        sign(ledger, yieldInput("ethereum-eth-lido-staking"))
      );

      expect(failure._tag).toBe("WalletBroadcastError");
    })
  );
});
