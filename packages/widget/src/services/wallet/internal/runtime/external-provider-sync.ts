import { Effect, Ref, Result, type Scope, Stream } from "effect";

import type { WalletRoutingId } from "../../../../domain/wallet/network.ts";
import {
  diffWidgetWalletConfig,
  selectWidgetBootstrapSnapshot,
} from "../../../config/widget-bootstrap-snapshot.ts";
import { WidgetConfigService } from "../../../config/widget-config.ts";
import {
  WalletIntegrationError,
  WalletRuntimeInvariantError,
} from "../../wallet-errors.ts";
import {
  ignoredExternalProviderChainIds,
  isExternalProviderConnector,
} from "../adapters/external-provider/index.ts";
import type { WalletBootstrapResult } from "./bootstrap.ts";
import type { WalletStateContext, WalletStateRuntime } from "./state.ts";

type SynchronizationMemory = {
  readonly accountNotification: string | null;
  readonly chainNotification: string | null;
  readonly connecting: {
    readonly address: string;
    readonly key: string;
  } | null;
  readonly supportedChainsNotification: string | null;
};

const initialMemory: SynchronizationMemory = {
  accountNotification: null,
  chainNotification: null,
  connecting: null,
  supportedChainsNotification: null,
};

const runConnectorNotification = Effect.fn("runConnectorNotification")(
  function* (notify: () => void) {
    yield* Effect.try({
      try: notify,
      catch: (cause) =>
        new WalletIntegrationError({
          cause,
          message: "External provider notification failed",
          operation: "external-provider-notification",
        }),
    }).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("External provider notification failed").pipe(
          Effect.annotateLogs({ cause })
        )
      )
    );
  }
);

export const installExternalProviderSynchronization = Effect.fn(
  "installExternalProviderSynchronization"
)(function* ({
  bootstrap,
  state,
}: {
  readonly bootstrap: WalletBootstrapResult;
  readonly state: WalletStateRuntime;
}): Effect.fn.Return<void, never, Scope.Scope | WidgetConfigService> {
  const config = yield* WidgetConfigService;
  const memory = yield* Ref.make(initialMemory);
  const reportedIgnoredKeys = yield* Ref.make<ReadonlyArray<string>>([]);

  const failInvariant = Effect.fn("failInvariant")(function* (
    reason: WalletRuntimeInvariantError["reason"],
    annotations: Record<string, unknown> = {}
  ) {
    const error = new WalletRuntimeInvariantError({ reason });
    yield* Effect.logError("Wallet Runtime invariant violated").pipe(
      Effect.annotateLogs({
        event: "wallet_runtime_invariant_violated",
        reason,
        ...annotations,
      })
    );
    yield* state.failInvariant(error);
  });

  const reportIgnoredWalletProps = Effect.fn("reportIgnoredWalletProps")(
    function* ({
      event,
      keys,
      message,
    }: {
      readonly event: string;
      readonly keys: ReadonlyArray<string>;
      readonly message: string;
    }) {
      const reported = yield* Ref.get(reportedIgnoredKeys);
      const fresh = keys.filter((key) => !reported.includes(key));
      if (fresh.length === 0) return;

      yield* Ref.update(reportedIgnoredKeys, (current) => [
        ...current,
        ...fresh,
      ]);
      yield* Effect.logWarning(message).pipe(
        Effect.annotateLogs({
          event,
          keys: fresh,
        })
      );
    }
  );

  const synchronize = Effect.fn("synchronize")(function* (
    context: WalletStateContext
  ) {
    if (!bootstrap.externalProviders) {
      return;
    }

    const matchingConnectors = context.core.connectors.filter(
      isExternalProviderConnector
    );
    if (matchingConnectors.length === 0) {
      return yield* failInvariant("external-provider-connector-missing");
    }
    if (matchingConnectors.length !== 1) {
      return yield* failInvariant("external-provider-connector-mismatch");
    }
    const connector = matchingConnectors[0];
    if (!connector) {
      return yield* failInvariant("external-provider-connector-missing");
    }
    const connection = context.core.connection;
    if (
      connection.connector &&
      !isExternalProviderConnector(connection.connector)
    ) {
      return yield* failInvariant("external-provider-connector-mismatch");
    }

    const snapshot = bootstrap.externalProviders.current;
    const currentChain = connector.hostChainFor(snapshot.currentChain);
    const currentChainId: WalletRoutingId =
      currentChain ??
      connection.chainId ??
      bootstrap.controller.wagmiConfig.state.chainId;
    const supportedChainIds = snapshot.supportedChainIds;
    const currentMemory = yield* Ref.get(memory);
    // A raw host takes any network's transactions, a generic one only some.
    const supportedChainsKey = `${connector.uid}:${snapshot.type}:${currentChainId}:${
      supportedChainIds?.join(",") ?? "all"
    }`;
    if (currentMemory.supportedChainsNotification !== supportedChainsKey) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        supportedChainsNotification: supportedChainsKey,
      }));
      const notification = yield* Effect.try({
        try: () =>
          connector.onSupportedChainsChanged({
            currentChainId,
            supportedChainIds,
          }),
        catch: (cause) =>
          new WalletIntegrationError({
            cause,
            message: "External provider supported chains update failed",
            operation: "external-provider-supported-chains-update",
          }),
      }).pipe(Effect.result);
      if (Result.isFailure(notification)) {
        return yield* failInvariant(
          "external-provider-supported-chains-update-failed",
          { cause: notification.failure.cause }
        );
      }
    }

    if (
      connection.status === "disconnected" &&
      snapshot.currentAddress &&
      currentMemory.connecting === null
    ) {
      const address = snapshot.currentAddress;
      const key = `${connector.uid}:${address}`;
      yield* Ref.update(memory, (current) => ({
        ...current,
        connecting: { address, key },
      }));
      yield* bootstrap.controller.actions.connect({ connector }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("External provider connection failed").pipe(
            Effect.annotateLogs({ cause })
          )
        ),
        Effect.ensuring(
          Ref.update(memory, (current) =>
            current.connecting?.key === key
              ? { ...current, connecting: null }
              : current
          )
        ),
        Effect.forkScoped({ startImmediately: true })
      );
      return;
    }

    if (
      connection.status !== "connected" ||
      connection.connector?.uid !== connector.uid
    ) {
      return;
    }

    if (currentMemory.connecting) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        connecting: null,
      }));
    }
    const accountKey = `${connector.uid}:${connection.address ?? ""}:${snapshot.currentAddress}`;
    const chainKey = `${connector.uid}:${connection.chainId ?? ""}:${
      currentChain ?? ""
    }`;
    // A raw host's account belongs to its network: applied one by one, the new
    // account would show, and be read, on the network before.
    if (
      snapshot.type === "raw" &&
      snapshot.currentAddress &&
      connection.address !== snapshot.currentAddress &&
      currentChain !== undefined &&
      connection.chainId !== currentChain
    ) {
      if (
        currentMemory.accountNotification !== accountKey ||
        currentMemory.chainNotification !== chainKey
      ) {
        yield* Ref.update(memory, (current) => ({
          ...current,
          accountNotification: accountKey,
          chainNotification: chainKey,
        }));
        yield* runConnectorNotification(() =>
          connector.onAccountMoved({
            address: snapshot.currentAddress,
            chainId: currentChain,
          })
        );
      }
      return;
    }
    if (connection.address === snapshot.currentAddress) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        accountNotification: null,
      }));
    } else if (currentMemory.accountNotification !== accountKey) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        accountNotification: accountKey,
      }));
      yield* runConnectorNotification(() =>
        connector.onAccountsChanged([snapshot.currentAddress])
      );
    }

    if (currentChain === undefined || connection.chainId === currentChain) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        chainNotification: null,
      }));
    } else if (currentMemory.chainNotification !== chainKey) {
      yield* Ref.update(memory, (current) => ({
        ...current,
        chainNotification: chainKey,
      }));
      yield* runConnectorNotification(() =>
        connector.onChainChanged(currentChain.toString())
      );
    }
  });

  const settings = config.values.pipe(
    Stream.mapEffect((next) =>
      Effect.gen(function* () {
        const difference = diffWidgetWalletConfig(
          selectWidgetBootstrapSnapshot(next).wallet,
          bootstrap.snapshot.config.wallet
        );
        const snapshot = next.externalProviders;

        if (difference.material.length > 0) {
          yield* reportIgnoredWalletProps({
            event: "wallet_topology_changed",
            keys: difference.material,
            message: "Wallet topology changed after bootstrap and was ignored",
          });
        }

        if (difference.opaque.length > 0) {
          yield* reportIgnoredWalletProps({
            event: "wallet_config_function_unstable",
            keys: difference.opaque,
            message:
              "Wallet configuration functions changed identity after bootstrap and were ignored",
          });
        }

        if (
          (snapshot !== undefined) !==
          (bootstrap.externalProviders !== undefined)
        ) {
          yield* failInvariant("external-provider-presence-changed");
          return snapshot;
        }

        if (snapshot && bootstrap.externalProviders) {
          bootstrap.externalProviders.current = snapshot;
          for (const connector of bootstrap.controller.wagmiConfig.connectors) {
            if (isExternalProviderConnector(connector)) {
              connector.onHostReported();
            }
          }
          yield* reportIgnoredWalletProps({
            event: "external_provider_chains_ignored",
            keys: ignoredExternalProviderChainIds(
              bootstrap.controller.wagmiConfig.chains,
              snapshot
            ).map(String),
            message:
              "External provider chains are not enabled for this widget and were ignored",
          });
        }

        return snapshot;
      })
    )
  );

  yield* Stream.zipLatestAll(state.contexts, settings).pipe(
    Stream.runForEach(([context]) => synchronize(context)),
    Effect.forkScoped({ startImmediately: true })
  );
});
