import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";

import {
  type LedgerSelection,
  makeLedgerSigner,
} from "../../../src/services/wallet/internal/adapters/ledger/signer.ts";
import { evmPayload } from "../../fixtures/payloads.ts";
import { ownedTransaction } from "../../support/connector-signer.ts";

const address = "0x1111111111111111111111111111111111111111";
const input = {
  ...ownedTransaction({ address, network: "ethereum", tx: evmPayload }),
  ledgerHwAppId: "ethereum",
};
/** What Ledger's conversion makes of `evmPayload`. */
const prepared = {
  amount: "0",
  family: "ethereum",
  recipient: address,
} as const;

const makeSigner = (
  selection: LedgerSelection | undefined = {
    account: { address, id: "ledger-account" },
    network: "ethereum",
  }
) => {
  const prepareTransaction = vi.fn(() => Effect.succeed(prepared));
  const signAndBroadcast = vi.fn<(accountId: string) => Promise<string>>(
    async () => "0xledger-hash"
  );
  const signer = makeLedgerSigner({
    prepareTransaction: prepareTransaction as never,
    selection: () => selection,
    walletApiClient: { transaction: { signAndBroadcast } } as never,
  });
  return { prepareTransaction, signAndBroadcast, signer };
};

describe("Ledger wallet signer", () => {
  it.effect("prepares, deserializes, selects the account, and broadcasts", () =>
    Effect.gen(function* () {
      const ledger = makeSigner();

      expect(yield* ledger.signer.signTransaction(input)).toEqual({
        broadcasted: true,
        signedTx: "0xledger-hash",
      });
      expect(ledger.prepareTransaction).toHaveBeenCalledWith({
        family: "yield",
        network: "ethereum",
        tx: evmPayload,
        txMeta: input.txMeta,
      });
      expect(ledger.signAndBroadcast).toHaveBeenCalledWith(
        "ledger-account",
        expect.objectContaining({ family: "ethereum", recipient: address }),
        { hwAppId: "ethereum" }
      );
    })
  );

  it.effect("signs for a token account through the account that holds it", () =>
    Effect.gen(function* () {
      const ledger = makeSigner({
        account: { address, id: "token", parentAccountId: "parent" },
        network: "ethereum",
      });

      yield* ledger.signer.signTransaction(input);

      expect(ledger.signAndBroadcast.mock.calls[0]?.[0]).toBe("parent");
    })
  );

  it.effect("requires a selected account before preparing", () =>
    Effect.gen(function* () {
      const prepareTransaction = vi.fn();
      const signer = makeLedgerSigner({
        prepareTransaction,
        selection: () => undefined,
        walletApiClient: {} as never,
      });

      expect((yield* Effect.flip(signer.signTransaction(input)))._tag).toBe(
        "WalletCapabilityUnavailableError"
      );
      expect(prepareTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect.each([
    {
      name: "another account",
      selection: {
        account: {
          address: "0x2222222222222222222222222222222222222222",
          id: "other",
        },
        network: "ethereum",
      },
      reason: "account-changed",
    },
    {
      name: "another Network",
      selection: {
        account: { address, id: "ledger-account" },
        network: "polygon",
      },
      reason: "network-changed",
    },
  ] as const)("does not sign once $name is selected", ({ reason, selection }) =>
    Effect.gen(function* () {
      const ledger = makeSigner(selection);

      expect(
        yield* Effect.flip(ledger.signer.signTransaction(input))
      ).toMatchObject({ _tag: "WalletOwnerMismatchError", reason });
      expect(ledger.signAndBroadcast).not.toHaveBeenCalled();
    })
  );

  it.effect("maps preparation and broadcast failures to distinct errors", () =>
    Effect.gen(function* () {
      const ledger = makeSigner();
      ledger.prepareTransaction.mockReturnValueOnce(
        Effect.fail("invalid tx") as never
      );
      const decodeFailure = yield* Effect.flip(
        ledger.signer.signTransaction(input)
      );
      ledger.signAndBroadcast.mockRejectedValue(new Error("rejected"));
      const broadcastFailure = yield* Effect.flip(
        ledger.signer.signTransaction(input)
      );

      expect(decodeFailure._tag).toBe("WalletDecodeError");
      expect(broadcastFailure._tag).toBe("WalletBroadcastError");
    })
  );
});
