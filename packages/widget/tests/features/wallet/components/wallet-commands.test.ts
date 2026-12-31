/** What the user's wallet commands answer when the wallet fails or declines. */
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { UserRejectedRequestError } from "viem";

import {
  AccountModalMessage,
  SwitchAccount,
} from "../../../../src/features/wallet/components/account-dialog.ts";
import {
  AddAccount,
  ConnectActionMessage,
} from "../../../../src/features/wallet/components/connect-button.ts";
import { walletCommandIdentity } from "../../../../src/services/wallet/wallet-command-identity.ts";
import {
  WalletIntegrationError,
  WalletSwitchError,
} from "../../../../src/services/wallet/wallet-errors.ts";
import {
  disconnectedLedgerConnectorState,
  type WalletState,
} from "../../../../src/services/wallet/wallet-state.ts";
import { makeTestWallet } from "../../../support/services/wallet-service.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const connection = connectedWallet();
const expected = walletCommandIdentity(connection);
const initialState: WalletState = {
  connection,
  ledger: disconnectedLedgerConnectorState,
};

const requestFailure = (cause: unknown) =>
  new WalletIntegrationError({
    cause,
    message: "could not request account",
    operation: "ledger-request-account",
  });

describe("AddAccount", () => {
  it.effect.each([
    {
      name: "the user declines",
      cause: new UserRejectedRequestError(new Error("Canceled by user")),
      answer: ConnectActionMessage.AddedAccount(),
    },
    {
      name: "the wallet fails",
      cause: new Error("Ledger Live is unreachable"),
      answer: ConnectActionMessage.FailedAddAccount(),
    },
  ])("answers when $name", ({ cause, answer }) =>
    Effect.gen(function* () {
      const wallet = yield* makeTestWallet({
        initialState,
        addAccount: () => Effect.fail(requestFailure(cause)),
      });
      assert.deepStrictEqual(
        yield* AddAccount.make({ expected }).effect.pipe(
          Effect.provide(
            AddAccount.layer.pipe(Layer.provideMerge(wallet.layer))
          )
        ),
        answer
      );
    })
  );
});

describe("SwitchAccount", () => {
  it.effect("answers when the wallet fails", () =>
    Effect.gen(function* () {
      const wallet = yield* makeTestWallet({
        initialState,
        switchAccount: () =>
          Effect.fail(
            new WalletSwitchError({
              cause: new Error("gone"),
              operation: "account",
              target: "ledger-account",
            })
          ),
      });
      assert.deepStrictEqual(
        yield* SwitchAccount.make({ address: "0x1", expected }).effect.pipe(
          Effect.provide(
            SwitchAccount.layer.pipe(Layer.provideMerge(wallet.layer))
          )
        ),
        AccountModalMessage.FailedSwitch()
      );
    })
  );
});
