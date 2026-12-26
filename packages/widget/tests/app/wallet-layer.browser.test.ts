/**
 * The Widget Instance's wallet (`walletLayer` over `instanceLayer`), built as
 * the Widget Instance builds it, with the element's Connector Source. Only
 * the API is mocked; the wallet is wagmi's mock connector.
 */
import { describe, expect, it } from "@effect/vitest";
import {
  Array as EArray,
  Context,
  Effect,
  Exit,
  Layer,
  Option,
  Scope,
  Stream,
} from "effect";
import { HttpResponse, http } from "msw";
import { mainnet, optimism } from "viem/chains";
import { afterAll, afterEach, beforeAll } from "vitest";

import { instanceLayer, walletLayer } from "../../src/app/instance-layer.ts";
import { WidgetConfigService } from "../../src/services/config/widget-config.ts";
import { HostEvents } from "../../src/services/host-events/host-events.ts";
import { HostWindow } from "../../src/services/navigation/router.ts";
import { WalletConnectorSource } from "../../src/services/wallet/wallet-connector-source.ts";
import { WalletService } from "../../src/services/wallet/wallet-service.ts";
import type { NormalizedWalletState } from "../../src/services/wallet/wallet-state.ts";
import { mockWalletListFactory } from "../journeys/support/mock-connector.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { network } from "../mocks/network.ts";
import { instanceSeed } from "../support/instance-seed.ts";

const account = "0x0000000000000000000000000000000000000001";

beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(() => {
  network.resetHandlers();
  localStorage.clear();
});

const enabledNetworks = (ids: ReadonlyArray<string>) =>
  network.use(
    http.get(yieldApiRoute("/v1/networks"), () =>
      HttpResponse.json(ids.map((id) => ({ id })))
    )
  );

/** Builds the wallet over `connectorSource` in `scope`, as an instance does. */
const buildWallet = (
  connectorSource: Layer.Layer<WalletConnectorSource>,
  scope: Scope.Scope
) =>
  Effect.gen(function* () {
    const seed = yield* instanceSeed({ apiKey: "key", variant: "default" });
    const context = yield* Layer.buildWithScope(
      walletLayer.pipe(
        Layer.provideMerge(instanceLayer),
        Layer.provideMerge(
          Layer.mergeAll(
            Layer.succeed(WidgetConfigService, seed.service),
            HostEvents.layer(document.createElement("div")),
            connectorSource,
            Layer.succeed(HostWindow, window)
          )
        )
      ),
      scope
    );
    return Context.get(context, WalletService);
  });

/** The wallet's latest connection, as the Widget Instance's subscribers see it. */
const watchConnection = (
  service: WalletService["Service"],
  scope: Scope.Scope
) =>
  Effect.gen(function* () {
    const latest: { connection?: NormalizedWalletState } = {};
    yield* Stream.runForEach(service.states, ({ connection }) =>
      Effect.sync(() => {
        latest.connection = connection;
      })
    ).pipe(Effect.forkIn(scope));
    return () => latest.connection;
  });

/** Waits until `assertion` passes, as the wallet settles in the background. */
const poll = (assertion: () => Promise<unknown>) => Effect.promise(assertion);

describe("The Widget Instance's wallet", () => {
  it.live(
    "acquires the Connector Source once and releases it with the instance",
    () =>
      Effect.gen(function* () {
        enabledNetworks(["ethereum"]);
        let acquired = 0;
        let released = 0;
        const counted = Layer.effect(
          WalletConnectorSource,
          Effect.acquireRelease(
            Effect.sync(() => {
              acquired += 1;
              return WalletConnectorSource.of({
                walletListFactory: mockWalletListFactory({
                  accounts: [account],
                }),
              });
            }),
            () =>
              Effect.sync(() => {
                released += 1;
              })
          )
        );
        const scope = yield* Scope.make();

        yield* buildWallet(counted, scope);
        expect(acquired).toBe(1);
        expect(released).toBe(0);

        yield* Scope.close(scope, Exit.void);
        expect(released).toBe(1);
      })
  );

  it.live("reports logout, reconnect and switching on its own wallet", () =>
    Effect.gen(function* () {
      enabledNetworks(["ethereum", "optimism"]);
      const scope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));
      const service = yield* buildWallet(
        WalletConnectorSource.layer(
          mockWalletListFactory({ accounts: [account] })
        ),
        scope
      );
      const connection = yield* watchConnection(service, scope);
      const connectors = Option.getOrThrow(
        yield* Stream.runHead(service.connectors)
      );
      const connector = EArray.getUnsafe(connectors, 0);

      yield* poll(() =>
        expect
          .poll(() => connection(), { timeout: 10_000 })
          .toMatchObject({ address: account, status: "connected" })
      );

      yield* service.logout;
      yield* poll(() =>
        expect.poll(() => connection()?.status).toBe("disconnected")
      );

      yield* service.connect({ connector });
      yield* poll(() =>
        expect.poll(() => connection()?.status).toBe("connected")
      );

      yield* service.selectNetwork({ intent: "Host", chainId: optimism.id });
      yield* poll(() =>
        expect.poll(() => connection()?.chain?.id).toBe(optimism.id)
      );
    })
  );

  it.live(
    "goes on without a wallet when the API refuses the region, and fails otherwise",
    () =>
      Effect.gen(function* () {
        const refuse = (body: object, status: number) =>
          network.use(
            http.get(yieldApiRoute("/v1/networks"), () =>
              HttpResponse.json(body, { status })
            )
          );
        const source = WalletConnectorSource.layer(
          mockWalletListFactory({ accounts: [account] })
        );

        refuse({ message: "Internal error" }, 500);
        const failed = yield* Effect.scoped(
          Effect.flatMap(Effect.scope, (scope) => buildWallet(source, scope))
        ).pipe(Effect.exit);
        expect(Exit.isFailure(failed)).toBe(true);

        refuse(
          {
            code: 403,
            countryCode: "US",
            message: "Access denied",
            regionCode: "US-CA",
            tags: ["Pending Litigation"],
            type: "GEO_LOCATION",
          },
          403
        );
        const scope = yield* Scope.make();
        yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));
        const service = yield* buildWallet(source, scope);
        expect((yield* service.state).connection.status).toBe("disconnected");
        expect(service.enabledNetworks.size).toBe(0);
        expect(service.getEvmChain(mainnet.id)).toBeUndefined();
        expect(
          Exit.isFailure(yield* Effect.exit(service.getEvmClient(mainnet.id)))
        ).toBe(true);
      })
  );
});
