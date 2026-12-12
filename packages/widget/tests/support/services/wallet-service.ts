import { Effect, Layer, Stream, SubscriptionRef } from "effect";

import { WalletService } from "../../../src/services/wallet/wallet-service.ts";
import type { WalletState } from "../../../src/services/wallet/wallet-state.ts";

type TestWalletService = WalletService["Service"];

export type TestWalletBehaviorOptions = Readonly<{
  readonly addLedgerAccount?: TestWalletService["addLedgerAccount"];
  readonly connect?: TestWalletService["connect"];
  readonly connectionAttempt?: TestWalletService["connectionAttempt"];
  readonly connectionAttempts?: TestWalletService["connectionAttempts"];
  readonly enabledNetworks?: TestWalletService["enabledNetworks"];
  readonly logout?: TestWalletService["logout"];
  readonly signMessage?: TestWalletService["signMessage"];
  readonly canSignPermit?: TestWalletService["canSignPermit"];
  readonly signPermit?: TestWalletService["signPermit"];
  readonly signTypedData?: TestWalletService["signTypedData"];
  readonly signTransaction?: TestWalletService["signTransaction"];
  readonly switchAccount?: TestWalletService["switchAccount"];
  readonly switchChain?: TestWalletService["switchChain"];
  readonly getEvmChain?: TestWalletService["getEvmChain"];
  readonly getEvmClient?: TestWalletService["getEvmClient"];
}>;

export type TestWalletOptions = TestWalletBehaviorOptions &
  (
    | Readonly<{
        readonly initialState: WalletState;
        readonly state?: never;
      }>
    | Readonly<{
        readonly initialState?: never;
        readonly state: SubscriptionRef.SubscriptionRef<WalletState>;
      }>
  );

const unexpectedWalletCommand = <A>(method: string): Effect.Effect<A> =>
  Effect.die(`makeTestWallet: unexpected call to ${method}`);

export const makeTestWallet = Effect.fn("makeTestWallet")(function* (
  options: TestWalletOptions
) {
  const state = options.state
    ? options.state
    : yield* SubscriptionRef.make(options.initialState);
  const service = WalletService.of({
    addLedgerAccount:
      options.addLedgerAccount ??
      (() => unexpectedWalletCommand("addLedgerAccount")),
    connect: options.connect ?? (() => unexpectedWalletCommand("connect")),
    connectionAttempt:
      options.connectionAttempt ?? Effect.succeed({ _tag: "Idle" }),
    connectionAttempts:
      options.connectionAttempts ?? Stream.succeed({ _tag: "Idle" }),
    availability: Stream.succeed(new Map()),
    connectors: Stream.succeed([]),
    detectAvailability: Effect.void,
    enabledNetworks: options.enabledNetworks ?? new Set(),
    externalProviderChainsEnabled: Stream.succeed(true),
    logout: options.logout ?? unexpectedWalletCommand("logout"),
    signMessage:
      options.signMessage ?? (() => unexpectedWalletCommand("signMessage")),
    canSignPermit: options.canSignPermit ?? Effect.succeed(true),
    signPermit:
      options.signPermit ?? (() => unexpectedWalletCommand("signPermit")),
    signTypedData:
      options.signTypedData ?? (() => unexpectedWalletCommand("signTypedData")),
    signTransaction:
      options.signTransaction ??
      (() => unexpectedWalletCommand("signTransaction")),
    state: SubscriptionRef.get(state),
    states: SubscriptionRef.changes(state),
    switchAccount:
      options.switchAccount ?? (() => unexpectedWalletCommand("switchAccount")),
    switchChain:
      options.switchChain ?? (() => unexpectedWalletCommand("switchChain")),
    getEvmChain: options.getEvmChain ?? (() => undefined),
    getEvmClient:
      options.getEvmClient ?? (() => unexpectedWalletCommand("getEvmClient")),
  });

  return {
    layer: Layer.succeed(WalletService, service),
    service,
    setState: (next: WalletState) => SubscriptionRef.set(state, next),
    walletState: SubscriptionRef.get(state),
  } as const;
});
