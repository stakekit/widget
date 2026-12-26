/**
 * `?devtools` (development only): the widget's root mounted with
 * `BrowserHost.mount` in a shadow root of a playground element, rather than
 * by `<yield-widget>`, so Effect UI's DevTools (the Vite plugin) can pause it,
 * travel in time and dispatch to it as to any app root.
 *
 * It does what the element does for one Host Configuration: checks it once,
 * starts the Widget Instance, provides the element's services and dispatches
 * the same `yield-*` events on `host`. Host Configuration changes reload the
 * page; the host's methods are not wired (send `SwitchedChain` and
 * `RequestedHelp` from the DevTools instead).
 */
import { Effect, Layer, type Scope } from "effect";
import { BrowserHost } from "effect/ui/html";

import {
  installPageCss,
  shadowSheet,
} from "../../src/app/element/stylesheets.ts";
import { escapeGuard } from "../../src/app/element/yield-widget-element.ts";
import { type RootState, Root } from "../../src/app/root.ts";
import { unavailableNotice } from "../../src/app/shell-notice.ts";
import {
  checkHostConfiguration,
  type HostInput,
  rejectedPresentation,
} from "../../src/services/config/host-configuration.ts";
import {
  connectContextAt,
  WidgetConfigService,
} from "../../src/services/config/widget-config.ts";
import {
  dispatchHostEvent,
  HostEvents,
} from "../../src/services/host-events/host-events.ts";
import { ExternalNavigation } from "../../src/services/navigation/external-navigation.ts";
import { HostWindow } from "../../src/services/navigation/router.ts";
import { trackEventDetail } from "../../src/services/tracking/types.ts";
import { standaloneTranslator } from "../../src/services/translation/widget-translation.ts";
import { WalletConnectorSource } from "../../src/services/wallet/wallet-connector-source.ts";
import { makeOverlayStack, OverlayStack } from "../../src/ui/composition.ts";

/** The root's state for one Host Configuration, dispatching its issues on `host`. */
const rootState = (host: HTMLElement, input: HostInput) =>
  Effect.gen(function* () {
    const check = checkHostConfiguration(
      input,
      undefined,
      connectContextAt(host.ownerDocument.URL)
    );
    if (check._tag === "Rejected") {
      dispatchHostEvent(host, "yield-config-error", { issues: check.issues });
      const unavailable: RootState = {
        _tag: "Unavailable",
        presentation: rejectedPresentation(input),
      };
      return unavailable;
    }
    for (const warning of check.warnings) {
      dispatchHostEvent(host, "yield-config-warning", warning);
    }
    if (check.errors.length > 0) {
      dispatchHostEvent(host, "yield-config-error", { issues: check.errors });
    }
    const service = yield* WidgetConfigService.make(
      check.configuration,
      check.initParams
    );
    const state: RootState = {
      _tag: "Ready",
      seed: {
        service,
        configuration: check.configuration,
        initParams: check.initParams,
      },
      configuration: check.configuration,
    };
    return state;
  });

/** Mounts the root in `host`'s shadow root for the life of the Scope. */
export const mountRoot = (
  host: HTMLElement,
  input: HostInput
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.gen(function* () {
    const document = host.ownerDocument;
    const window = document.defaultView ?? globalThis.window;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [shadowSheet(document)];
    installPageCss(document);
    const container = document.createElement("div");
    shadow.replaceChildren(container);

    const overlays = makeOverlayStack();
    const guard = escapeGuard(host, overlays);
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        window.addEventListener("keydown", guard, { capture: true })
      ),
      () =>
        Effect.sync(() =>
          window.removeEventListener("keydown", guard, { capture: true })
        )
    );

    const state = yield* rootState(host, input);
    const root = BrowserHost.mount(Root, { state }, container, {
      head: false,
      key: "yield-widget",
      onEmit: (event) => {
        switch (event._tag) {
          case "ChangedChainState":
            return dispatchHostEvent(host, "yield-chain-state", {
              selectedChainId: event.selectedChainId,
              chainIds: event.chainIds,
            });
          case "Failed":
            return dispatchHostEvent(host, "yield-error", {
              message: event.message,
            });
          case "CompletedMountAnimation":
            return dispatchHostEvent(
              host,
              "yield-mount-animation-complete",
              null
            );
          case "OpenedHelp":
            return dispatchHostEvent(
              host,
              "yield-track",
              trackEventDetail("Help modal opened", { modal: event.modal })
            );
        }
      },
      fallback: (_failure, h) => {
        dispatchHostEvent(host, "yield-error", {
          message: "The widget failed unexpectedly",
        });
        return unavailableNotice(h, { translator: standaloneTranslator() });
      },
    }).pipe(
      Layer.provide(
        Layer.mergeAll(
          HostEvents.layer(host),
          Layer.succeed(OverlayStack, overlays),
          WalletConnectorSource.defaultLayer,
          ExternalNavigation.layer
        ).pipe(Layer.provideMerge(Layer.succeed(HostWindow, window)))
      )
    );
    yield* Layer.build(root);
  });
