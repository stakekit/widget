import { describe, expect, it, vi } from "@effect/vitest";
import type { Account } from "@ledgerhq/wallet-api-client";
import type { Connector } from "@wagmi/core";
import { Effect, Schema } from "effect";
import { type Chain, zeroAddress } from "viem";

import {
  TransactionHash,
  WalletAddress,
  WalletSignature,
} from "../../../src/domain/identity/identifiers.ts";
import type { Network } from "../../../src/domain/network/network.ts";
import {
  asWidgetConnector,
  type WalletSigner,
} from "../../../src/services/wallet/internal/adapters/wallet-signer.ts";
import {
  canRouteWalletPermit,
  routeWalletAccountSwitch,
  routeWalletLedgerAccountRequest,
  routeWalletMessage,
  routeWalletTransaction,
  routeWalletTypedData,
  type WalletRoutingContext,
} from "../../../src/services/wallet/internal/runtime/router.ts";
import type { WagmiActions } from "../../../src/services/wallet/internal/runtime/wagmi-actions.ts";
import { walletCommandIdentity } from "../../../src/services/wallet/wallet-command-identity.ts";
import {
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../../src/services/wallet/wallet-state.ts";

const walletAddress = Schema.decodeSync(WalletAddress)(zeroAddress);
const owner = { address: walletAddress, network: "ethereum" as const };

const transactionInput = {
  execution: Symbol("Execution"),
  owner,
  family: "yield" as const,
  ledgerHwAppId: null,
  network: "ethereum" as Network,
  tx: JSON.stringify({
    chainId: 1,
    data: "0x",
    from: zeroAddress,
    gasLimit: "21000",
    gasPrice: "1",
    nonce: 1,
    to: zeroAddress,
    type: 0,
  }),
  txMeta: {} as never,
};

const typedData = {
  domain: { chainId: 1, name: "Borrow Authorization" },
  message: { owner: zeroAddress },
  primaryType: "Authorization",
  types: {
    Authorization: [{ name: "owner", type: "address" }],
  },
} as const;

const typedDataInput = { owner, txMeta: {} as never, typedData };

const makeConnector = (uid: string) =>
  ({ id: uid, uid }) as unknown as Connector;

/** A connector the widget built, which signs with `signer`. */
const ownedConnector = (id: string, signer: WalletSigner | null) => ({
  ...makeConnector(id),
  ...asWidgetConnector({ signer, releaseListeners: () => {} }),
});

const connectedState = (
  connector: Connector
): Extract<NormalizedWalletState, { readonly status: "connected" }> => ({
  additionalAddresses: null,
  address: walletAddress,
  chain: { id: 1 } as Chain,
  connector,
  connectorChains: [],
  isLedgerLive: false,
  isLedgerLiveAccountPlaceholder: false,
  ledgerAccounts: [],
  network: "ethereum",
  status: "connected",
});

const actions = () =>
  ({
    connect: vi.fn(() => Effect.die("unused")),
    disconnect: vi.fn(() => Effect.die("unused")),
    reconnect: vi.fn(() => Effect.die("unused")),
    sendEvmTransaction: vi.fn(() =>
      Effect.succeed({
        broadcasted: true as const,
        signedTx: TransactionHash.make("0xhash"),
      })
    ),
    signMessage: vi.fn(() =>
      Effect.succeed(WalletSignature.make("0xsignature"))
    ),
    signTypedData: vi.fn(() => Effect.succeed(WalletSignature.make("0xtyped"))),
    switchChain: vi.fn(() => Effect.die("unused")),
  }) satisfies WagmiActions;

const routingContext = (
  state: NormalizedWalletState,
  walletActions = actions()
): WalletRoutingContext => ({
  actions: walletActions,
  state,
});

describe("wallet router", () => {
  it.effect("requests a Ledger account on the requested chain", () =>
    Effect.gen(function* () {
      const targetChain = { id: 10 } as Chain;
      const requestAndSwitchAccount = vi.fn(() => Effect.succeed(targetChain));
      const connector = {
        id: "ledgerLive",
        requestAndSwitchAccount,
        uid: "ledger",
      } as never;
      const state = {
        ...connectedState(connector),
        isLedgerLive: true,
        isLedgerLiveAccountPlaceholder: true,
      };

      const outcome = yield* routeWalletLedgerAccountRequest(
        routingContext(state),
        targetChain
      );

      expect(outcome).toEqual({ _tag: "Added" });
      expect(requestAndSwitchAccount).toHaveBeenCalledWith(targetChain);
    })
  );

  it.effect(
    "fails commands with a typed capability error while disconnected",
    () =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(
          routeWalletTransaction(
            routingContext(disconnectedNormalizedWalletState),
            transactionInput
          )
        );

        expect(failure).toMatchObject({
          _tag: "WalletCapabilityUnavailableError",
          capability: "transaction",
          connectorId: null,
        });
      })
  );

  it.effect(
    "routes a generic EVM transaction through the bound Wagmi actions",
    () =>
      Effect.gen(function* () {
        const connector = makeConnector("evm");
        const walletActions = actions();

        yield* routeWalletTransaction(
          routingContext(connectedState(connector), walletActions),
          transactionInput
        );

        expect(walletActions.sendEvmTransaction).toHaveBeenCalledWith(
          expect.objectContaining({ account: zeroAddress, chainId: 1 })
        );
      })
  );

  it.effect("rejects non-EVM typed data before the Wagmi fallback", () =>
    Effect.gen(function* () {
      const connector = makeConnector("solana");
      const walletActions = actions();
      const state = {
        ...connectedState(connector),
        network: "solana" as const,
      };

      const failure = yield* Effect.flip(
        routeWalletTypedData(
          routingContext(state, walletActions),
          typedDataInput
        )
      );

      expect(failure).toMatchObject({
        _tag: "WalletCapabilityUnavailableError",
        capability: "typed-data",
        connectorId: "solana",
      });
      expect(walletActions.signTypedData).not.toHaveBeenCalled();
    })
  );

  it.effect("signs through the connector's own signer, not Wagmi", () =>
    Effect.gen(function* () {
      const signTransaction = vi.fn(() =>
        Effect.succeed({
          broadcasted: true as const,
          signedTx: TransactionHash.make("0xown"),
        })
      );
      const walletActions = actions();
      const routing = routingContext(
        connectedState(ownedConnector("ledgerLive", { signTransaction })),
        walletActions
      );

      expect(yield* routeWalletTransaction(routing, transactionInput)).toEqual({
        broadcasted: true,
        signedTx: "0xown",
      });
      expect(signTransaction).toHaveBeenCalledWith(transactionInput);
      expect(walletActions.sendEvmTransaction).not.toHaveBeenCalled();
    })
  );

  it.effect("fails a capability the connector's own signer lacks", () =>
    Effect.gen(function* () {
      const walletActions = actions();
      const routing = routingContext(
        connectedState(
          ownedConnector("ledgerLive", {
            signTransaction: () => Effect.die("unused"),
          })
        ),
        walletActions
      );

      expect(
        yield* Effect.flip(routeWalletTypedData(routing, typedDataInput))
      ).toMatchObject({
        _tag: "WalletCapabilityUnavailableError",
        capability: "typed-data",
        connectorId: "ledgerLive",
      });
      expect(
        yield* Effect.flip(
          routeWalletMessage(routing, { message: "hello", owner })
        )
      ).toMatchObject({
        _tag: "WalletCapabilityUnavailableError",
        capability: "message",
        connectorId: "ledgerLive",
      });
      expect(canRouteWalletPermit(routing)).toBe(false);
      expect(walletActions.signTypedData).not.toHaveBeenCalled();
      expect(walletActions.signMessage).not.toHaveBeenCalled();
    })
  );

  it.effect("signs with Wagmi for a widget connector without a signer", () =>
    Effect.gen(function* () {
      const walletActions = actions();

      yield* routeWalletMessage(
        routingContext(
          connectedState(ownedConnector("walletConnect", null)),
          walletActions
        ),
        { message: "hello", owner }
      );

      expect(walletActions.signMessage).toHaveBeenCalledWith({
        account: owner.address,
        message: "hello",
      });
    })
  );

  it.effect(
    "switches to the full Ledger address only on the wallet that offered it",
    () =>
      Effect.gen(function* () {
        const switchAccount = vi.fn();
        const account = { id: "second", address: "0x1234567890" } as Account;
        const ledger = {
          ...makeConnector("second"),
          id: "ledgerLive",
          switchAccount,
        };
        const state = {
          ...connectedState(ledger),
          ledgerAccounts: [
            { id: "first", address: "0x1234567800" } as Account,
            account,
          ],
        };
        const failure = yield* Effect.flip(
          routeWalletAccountSwitch(routingContext(state), {
            address: account.address,
            expected: walletCommandIdentity({
              ...state,
              connector: makeConnector("first"),
            }),
          })
        );
        expect(failure._tag).toBe("WalletCapabilityUnavailableError");
        expect(switchAccount).not.toHaveBeenCalled();

        yield* routeWalletAccountSwitch(routingContext(state), {
          address: account.address,
          expected: walletCommandIdentity(state),
        });
        expect(switchAccount).toHaveBeenCalledWith(account);
      })
  );
});
