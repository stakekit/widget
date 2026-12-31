/**
 * The playground's entry (`index.html`): the dev server and the website
 * build. It defines `<yield-widget>` (from source on the dev server, from the
 * package build in the website build, `vite/vite.config.playground.ts`), then
 * mounts the playground, or with `?gallery` the Design System gallery.
 */
import "./playground.css";
import "../src/define.ts";
import { Effect, Layer } from "effect";
import { BrowserHost } from "effect/ui/html";

import { EvmChainIds } from "../src/public-api/types.ts";
import { readConnectionSettings } from "./connection-settings.ts";
import { installDevConsole, logWalletEntry } from "./dev-console.ts";
import { Gallery } from "./gallery/gallery.ts";
import {
  mountedWallet,
  type PlaygroundSetup,
  readPlaygroundSetup,
} from "./playground-setup.ts";
import { HostWallet, Playground } from "./playground.ts";
import { connectInjectedWallet } from "./wallet/injected-wallet-backend.ts";
import {
  makePlaygroundWallet,
  type PlaygroundWallet,
} from "./wallet/playground-wallet.ts";
import { makeScriptedWalletBackend } from "./wallet/scripted-wallet-backend.ts";

/** Simulated wallet latency, long enough to see the widget's signing states. */
const scriptedWalletDelayMs = 800;

const startHostWallet = async (
  setup: PlaygroundSetup
): Promise<PlaygroundWallet | undefined> => {
  switch (mountedWallet(setup)) {
    case "builtin":
      return undefined;
    case "scripted":
      return makePlaygroundWallet({
        backend: makeScriptedWalletBackend({ delayMs: scriptedWalletDelayMs }),
        connection: {
          address: setup.scriptedAddress,
          chainId: EvmChainIds.Ethereum,
        },
        log: logWalletEntry,
      });
    case "injected": {
      const injected = await connectInjectedWallet();
      const wallet = makePlaygroundWallet({
        backend: injected.backend,
        connection: injected.connection,
        log: logWalletEntry,
      });
      injected.watch(wallet.controls);
      return wallet;
    }
  }
};

const container = document.getElementById("root");
if (container === null) throw new Error("The playground page has no #root");

const params = new URLSearchParams(window.location.search);

const start = async () => {
  if (params.has("gallery")) {
    return BrowserHost.mount(Gallery, {}, container);
  }
  const setup = readPlaygroundSetup(window.location.search);
  const started = await startHostWallet(setup).then(
    (wallet) => ({ wallet, startError: null }),
    (error: unknown) => {
      console.error("[playground] start failed", error);
      // Keep the panel reachable so a broken link can be changed or reset.
      return {
        wallet: undefined,
        startError: error instanceof Error ? error.message : String(error),
      };
    }
  );
  installDevConsole({ setup, wallet: started.wallet });
  return BrowserHost.mount(
    Playground,
    {
      setup,
      connection: readConnectionSettings(),
      envApiKey: import.meta.env.VITE_API_KEY,
      mode: params.has("devtools") ? "devtools" : "element",
      startError: started.startError,
      hostWallet: started.wallet,
    },
    container
  ).pipe(Layer.provide(HostWallet.layer(started.wallet)));
};

Effect.runFork(Layer.launch(await start()));
