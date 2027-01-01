import { Effect, Exit, Layer, Scope, Predicate } from "effect";
import type { Renderer } from "effect/ui";
import { BrowserHost } from "effect/ui/html";

import type {
  YieldWidgetConfiguration,
  YieldWidgetUpdate,
} from "../../domain/configuration/contract.ts";
import type {
  ChainState,
  ConfigurationIssue,
  HostEventDetails,
  HostEventType,
} from "../../domain/host-events/contract.ts";
import {
  type HostConfiguration,
  type HostConfigurationField,
  hostConfigurationFields,
  HostConfigurationStore,
  type HostInput,
  rejectedPresentation,
} from "../../services/config/host-configuration.ts";
import { hostWalletGuard } from "../../services/config/host-wallet.ts";
import {
  connectContextAt,
  WidgetConfigService,
} from "../../services/config/widget-config.ts";
import {
  dispatchHostEvent,
  HostEvents,
} from "../../services/host-events/host-events.ts";
import { ExternalNavigation } from "../../services/navigation/external-navigation.ts";
import { HostWindow } from "../../services/navigation/router.ts";
import { trackEventDetail } from "../../services/tracking/types.ts";
import { standaloneTranslator } from "../../services/translation/widget-translation.ts";
import {
  WalletConnectorSource,
  type WalletListFactory,
} from "../../services/wallet/wallet-connector-source.ts";
import { makeOverlayStack, OverlayStack } from "../../ui/composition.ts";
import {
  chainStateOf,
  type HelpType,
  helpTypes,
  Root,
  RootMessage,
  type RootModel,
  type RootState,
} from "../root.ts";
import { unavailableNotice } from "../shell-notice.ts";
import { type InstanceSeed, unexpectedFailure } from "../widget-instance.ts";
import { attributeDecoders, attributes } from "./attributes.ts";
import { guardScroll } from "./scroll-guard.ts";
import { installPageCss, shadowSheet } from "./stylesheets.ts";
import { version } from "./version.ts";

type MountedRoot = Readonly<{
  scope: Scope.Closeable;
  root: Renderer.Root<
    RootModel,
    typeof RootMessage.Type,
    { readonly state: RootState }
  >;
}>;

const upgradeProperties = ["config", ...hostConfigurationFields];

/** The kind of each field with an attribute. */
const fieldKinds = new Map(
  Object.values(attributes).map(({ field, kind }) => [field, kind] as const)
);

/**
 * A property write as its field's value. Preact unsets any field with `""`,
 * and Vue with `""` or, over a number, `0`; `""` over an unset boolean is
 * Vue's bare attribute (`<yield-widget hideGasFee>`). A host wallet cannot be
 * unset after mount: its `""` stays invalid, which disconnects it.
 */
const propertyValue = (
  field: HostConfigurationField,
  value: unknown,
  requested: unknown
): unknown => {
  const kind = fieldKinds.get(field);
  if (value === 0 && kind === "chainId") return undefined;
  if (value !== "" || field === "externalProviders") return value;
  return kind === "boolean" && typeof requested !== "boolean"
    ? true
    : undefined;
};

/** Each document's one Widget Instance (ADR 0001). */
const instances = new WeakMap<Document, YieldWidgetElement>();

const isHelpType = (value: unknown): value is HelpType =>
  helpTypes.some((type) => type === value);

/**
 * Harness only, not part of the contract: a `WalletListFactory` set under
 * this key before the element connects replaces the widget's wallet list,
 * as the parity harness's mock connectors do (`mountWidget`'s `wallets`).
 */
export const walletsTestSeam: unique symbol = Symbol.for(
  "@stakekit/widget/wallets"
);

const isWalletListFactory = (value: unknown): value is WalletListFactory =>
  typeof value === "function";

/**
 * Harness only, not part of the contract: navigations set under this key
 * before the element connects replace the widget's `ExternalNavigation`, so
 * a test records where the widget sends the page (`externalNavigations()`)
 * instead of following it.
 */
export const externalNavigationTestSeam: unique symbol = Symbol.for(
  "@stakekit/widget/external-navigation"
);

const isExternalNavigation = (
  value: unknown
): value is ExternalNavigation["Service"] =>
  Predicate.isObjectOrArray(value) && "assign" in value && "openTab" in value;

/**
 * The element's `ExternalNavigation`: the harness's, when one was set under
 * `externalNavigationTestSeam`, else the element's window's.
 */
const externalNavigationLayers = (
  window: Window | null,
  seam: unknown
): ReadonlyArray<Layer.Layer<ExternalNavigation>> => {
  if (isExternalNavigation(seam)) {
    return [Layer.succeed(ExternalNavigation, seam)];
  }
  if (window === null) return [];
  return [
    ExternalNavigation.layer.pipe(
      Layer.provide(Layer.succeed(HostWindow, window))
    ),
  ];
};

/**
 * Whether Escape lands on a search field with a query, which clears it
 * first (`SearchInput`): the popup around it closes on the next Escape.
 */
const clearsSearch = (
  target: EventTarget | undefined
): target is HTMLInputElement =>
  target instanceof HTMLInputElement &&
  target.type === "search" &&
  target.value !== "";

/**
 * The element's window-capture `keydown` listener (spec §6): Escape pressed
 * inside the widget while one of its popups is open closes the topmost popup
 * and never reaches the host's listeners, such as a host dialog that would
 * close around the widget; nor does the browser close a host's native dialog
 * or popover. On a search field with a query, the field clears it first: the
 * key goes to the field inside the shadow root only, where no host listener
 * hears it.
 */
export const escapeGuard =
  (element: Element, overlays: OverlayStack) =>
  (event: KeyboardEvent): void => {
    // The composed path sees through the shadow root; the window
    // listener's target is the host element.
    const path = event.composedPath();
    if (
      event.key !== "Escape" ||
      event.isComposing ||
      // Safari's key that ends a composition: `isComposing` is false by then.
      event.keyCode === 229 ||
      !overlays.isOpen() ||
      !path.includes(element)
    ) {
      return;
    }
    event.stopPropagation();
    const target = path[0];
    if (clearsSearch(target)) {
      // Not composed: it stays inside the shadow root, where the widget
      // delivers its events.
      const retargeted = new KeyboardEvent("keydown", {
        key: event.key,
        code: event.code,
        bubbles: true,
        cancelable: true,
      });
      if (!target.dispatchEvent(retargeted)) event.preventDefault();
      return;
    }
    event.preventDefault();
    overlays.escape();
  };

/**
 * Logs what the element reports to the host about its configuration, as the
 * old widget logged it (spec §2: logging stays).
 */
const logIssues = (
  log: Effect.Effect<void>,
  event: string,
  issues: ReadonlyArray<ConfigurationIssue>
): void => Effect.runSync(log.pipe(Effect.annotateLogs({ event, issues })));

/**
 * Node has no DOM, yet server rendering (Next.js, Nuxt, SvelteKit) evaluates
 * this module through the package root and the framework wrappers. There the
 * class extends a stand-in it never instantiates: only a browser defines it.
 */
const ElementBase: typeof HTMLElement =
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Node only: never constructed
  globalThis.HTMLElement ?? (class {} as unknown as typeof HTMLElement);

/**
 * `<yield-widget>` (spec §2, ADR 0016): the widget's own element over
 * `BrowserHost.mountEffect`, rendering into an open shadow root without focus
 * delegation.
 *
 * - One accessor per Host Configuration field and a kebab-case attribute per
 *   top-level scalar. Writes within one task are flushed in one microtask and
 *   checked as one Widget Configuration; the first mount waits for that
 *   flush.
 * - The root survives a synchronous move; removal closes its Scope, and
 *   inserting the element again starts a fresh Widget Instance.
 * - A second connected element in a document renders a notice and
 *   dispatches `yield-error`.
 */
export class YieldWidgetElement extends ElementBase {
  static readonly version: string = version;
  static readonly observedAttributes: ReadonlyArray<string> =
    Object.keys(attributes);

  static {
    // Defined in the class body, so the accessors reach the private store.
    for (const field of hostConfigurationFields) {
      Object.defineProperty(this.prototype, field, {
        configurable: true,
        enumerable: true,
        get(this: YieldWidgetElement) {
          return this.#host.read(field);
        },
        set(this: YieldWidgetElement, value: unknown) {
          this.#write(
            field,
            propertyValue(field, value, this.#host.read(field))
          );
        },
      });
    }
  }

  // The Host Configuration accessors the static block defines on the
  // prototype; `declare` types them without class fields that would shadow
  // them.
  declare apiKey: HostConfiguration["apiKey"];
  declare appearance: HostConfiguration["appearance"];
  declare baseUrl: HostConfiguration["baseUrl"];
  declare borrowApiUrl: HostConfiguration["borrowApiUrl"];
  declare borrowEnabled: HostConfiguration["borrowEnabled"];
  declare borrowMarketsScope: HostConfiguration["borrowMarketsScope"];
  declare chainIconMapping: HostConfiguration["chainIconMapping"];
  declare customTranslations: HostConfiguration["customTranslations"];
  declare disableAutoScrollToTop: HostConfiguration["disableAutoScrollToTop"];
  declare disableInitLayoutAnimation: HostConfiguration["disableInitLayoutAnimation"];
  declare disableInjectedProviderDiscovery: HostConfiguration["disableInjectedProviderDiscovery"];
  declare disableResizingInputFontSize: HostConfiguration["disableResizingInputFontSize"];
  declare externalProviders: HostConfiguration["externalProviders"];
  declare hideAccountAndChainSelector: HostConfiguration["hideAccountAndChainSelector"];
  declare hideChainSelector: HostConfiguration["hideChainSelector"];
  declare hideGasFee: HostConfiguration["hideGasFee"];
  declare hideNetworkLogo: HostConfiguration["hideNetworkLogo"];
  declare initialChain: HostConfiguration["initialChain"];
  declare institutionalWallets: HostConfiguration["institutionalWallets"];
  declare isSafe: HostConfiguration["isSafe"];
  declare language: HostConfiguration["language"];
  declare layout: HostConfiguration["layout"];
  declare mapWalletFn: HostConfiguration["mapWalletFn"];
  declare preferredTokenYieldsPerNetwork: HostConfiguration["preferredTokenYieldsPerNetwork"];
  declare tokenIconMapping: HostConfiguration["tokenIconMapping"];
  declare tonConnectManifestUrl: HostConfiguration["tonConnectManifestUrl"];
  declare validatorsConfig: HostConfiguration["validatorsConfig"];
  declare variant: HostConfiguration["variant"];
  declare walletPolicy: HostConfiguration["walletPolicy"];
  declare yieldCategoryOrder: HostConfiguration["yieldCategoryOrder"];
  declare yieldGrouping: HostConfiguration["yieldGrouping"];
  declare yieldProviderOrder: HostConfiguration["yieldProviderOrder"];
  declare yieldsApiUrl: HostConfiguration["yieldsApiUrl"];

  readonly #host = new HostConfigurationStore(() =>
    connectContextAt(this.ownerDocument.URL)
  );
  readonly #container: HTMLDivElement;
  #queued = false;
  #mounted: MountedRoot | undefined;
  #state: RootState | undefined;
  #seed: InstanceSeed | undefined;
  /** The Widget Instance's open popups, for the Escape guard (spec §6). */
  readonly #overlays = makeOverlayStack();
  /**
   * The document the element was last connected in: its window holds the
   * Escape guard, and it may hold the element's claim (ADR 0001).
   */
  #document: Document | undefined;

  constructor() {
    super();
    this.#container = this.ownerDocument.createElement("div");
    guardScroll(this.#container);
    this.attachShadow({ mode: "open" }).append(this.#container);
  }

  connectedCallback(): void {
    const document = this.ownerDocument;
    if (this.#document !== undefined && this.#document !== document) {
      // Moved into another document: the Widget Instance read the one it
      // left (its window, its stylesheets), so this document starts a fresh
      // one, unless it has its own already.
      this.#unmount();
    }
    this.#document = document;
    // The browser drops the shadow root's stylesheets with each change of
    // document, from the one that created the element too.
    const sheet = shadowSheet(document);
    if (this.shadowRoot?.adoptedStyleSheets.includes(sheet) === false) {
      this.shadowRoot.adoptedStyleSheets = [sheet];
    }
    installPageCss(document);
    document.defaultView?.addEventListener("keydown", this.#guardEscape, {
      capture: true,
    });
    // On upgrade apply the complete object before individual overrides.
    for (const field of upgradeProperties) {
      if (Object.hasOwn(this, field)) {
        const value: unknown = Reflect.get(this, field);
        Reflect.deleteProperty(this, field);
        Reflect.set(this, field, value);
      }
    }
    // Back from a synchronous move: still the document's Widget Instance,
    // unless an element connected meanwhile claimed it.
    if (
      this.#state !== undefined &&
      this.#state._tag !== "Refused" &&
      !this.#claim()
    ) {
      this.#unmount();
    }
    // The first mount waits for the writes of this task. A move writes
    // nothing, so there is nothing to check again.
    if (this.#state === undefined) this.#schedule();
  }

  disconnectedCallback(): void {
    // The document it left: on a move into another document, the element
    // has been adopted by the new one before this runs.
    const document = this.#document;
    if (document === undefined) return;
    document.defaultView?.removeEventListener("keydown", this.#guardEscape, {
      capture: true,
    });
    // Released at once, so an element connected in the same task can mount.
    if (instances.get(document) === this) instances.delete(document);
    // A synchronous move reconnects before this runs, keeping the root.
    queueMicrotask(() => {
      if (!this.isConnected) this.#unmount();
    });
  }

  get config(): HostInput {
    return this.#host.snapshot();
  }

  set config(value: YieldWidgetConfiguration) {
    this.#host.writeFields("config", value);
    this.#schedule();
  }

  update(patch: YieldWidgetUpdate): void {
    this.#host.writeFields("update", patch);
    this.#schedule();
  }

  attributeChangedCallback(
    name: string,
    _previous: string | null,
    value: string | null
  ): void {
    const attribute = attributes[name];
    if (attribute) {
      this.#write(attribute.field, attributeDecoders[attribute.kind](value));
    }
  }

  /**
   * Switches the wallet to `chainId`, as the host's own picker in the
   * `chain-picker` slot asks; a chain the wallet cannot switch to is a
   * `yield-config-warning`.
   */
  switchChain(chainId: number): void {
    // After any flush this task queued, so it sees what the host just set.
    queueMicrotask(() => {
      const chainState = this.#currentChainState();
      if (chainState?.chainIds.includes(chainId) !== true) {
        this.#dispatch("yield-config-warning", {
          path: "switchChain",
          message: `${String(chainId)} is not a chain the widget can switch to`,
        });
        return;
      }
      this.#mounted?.root.send(RootMessage.SwitchedChain({ chainId }));
    });
  }

  /**
   * Opens the help dialog inside the widget, over a notice too; without a
   * widget to open it in, it is a `yield-config-warning`.
   */
  openHelp(type: HelpType): void {
    queueMicrotask(() => {
      if (!isHelpType(type)) {
        this.#dispatch("yield-config-warning", {
          path: "openHelp",
          message: `${String(type)} is not a help topic: use ${helpTypes.join(" or ")}`,
        });
        return;
      }
      if (this.#mounted === undefined || this.#state?._tag === "Refused") {
        this.#dispatch("yield-config-warning", {
          path: "openHelp",
          message: "this widget is not shown on the page, so no help opened",
        });
        return;
      }
      this.#mounted.root.send(RootMessage.RequestedHelp({ type }));
    });
  }

  #write(field: HostConfigurationField, value: unknown) {
    this.#host.write(field, value);
    this.#schedule();
  }

  #schedule() {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      if (this.isConnected) this.#flush();
    });
  }

  #dispatch<K extends HostEventType>(type: K, detail: HostEventDetails[K]) {
    dispatchHostEvent(this, type, detail);
  }

  #flush() {
    if (this.#state?._tag === "Refused") return;
    if (this.#state === undefined && !this.#claim()) {
      this.#dispatch("yield-error", {
        message:
          "Only one <yield-widget> per document is supported; this one does not render the widget.",
      });
      this.#render({ _tag: "Refused" });
      return;
    }
    const check = this.#host.flush();
    if (check._tag === "Rejected") {
      this.#dispatch("yield-config-error", { issues: check.issues });
      if (check.initial) {
        logIssues(
          Effect.logError("Initial Widget Configuration is invalid"),
          "invalid_initial_widget_configuration",
          check.issues
        );
        this.#render({
          _tag: "Unavailable",
          presentation: rejectedPresentation(this.#host.snapshot()),
        });
      } else {
        logIssues(
          Effect.logWarning("Widget Configuration update rejected"),
          "invalid_widget_configuration_update",
          check.issues
        );
      }
      return;
    }
    const { warnings } = check;
    for (const warning of warnings) {
      this.#dispatch("yield-config-warning", warning);
    }
    if (warnings.length > 0) {
      logIssues(
        Effect.logWarning("Host Configuration values ignored"),
        "widget_configuration_values_ignored",
        warnings
      );
    }
    if (check.errors.length > 0) {
      this.#dispatch("yield-config-error", { issues: check.errors });
      logIssues(
        Effect.logWarning("Widget Configuration changes rejected"),
        "widget_configuration_changes_rejected",
        check.errors
      );
    }
    const configuration = this.#guardHostWallet(check.configuration);
    if (this.#seed) {
      Effect.runSync(this.#seed.service.apply(configuration));
    } else {
      this.#seed = {
        service: Effect.runSync(
          WidgetConfigService.make(configuration, check.initParams)
        ),
        configuration,
        initParams: check.initParams,
      };
    }
    this.#render({ _tag: "Ready", seed: this.#seed, configuration });
    // The root has no props-change hook, so the element reports the chain
    // state after each flush, changed or not, as `chainModal` rendered again
    // with each props change (spec §2).
    const chainState = this.#currentChainState();
    if (chainState) this.#dispatch("yield-chain-state", chainState);
  }

  /** Becomes the document's Widget Instance, unless another element is. */
  #claim() {
    const current = instances.get(this.ownerDocument);
    if (current !== undefined && current !== this) return false;
    instances.set(this.ownerDocument, this);
    return true;
  }

  #render(state: RootState) {
    this.#state = state;
    if (this.#mounted) {
      this.#mounted.root.setProps({ state });
      return;
    }
    const scope = Effect.runSync(Scope.make());
    const window = this.ownerDocument.defaultView;
    const wallets: unknown = Reflect.get(this, walletsTestSeam);
    const services = Layer.mergeAll(
      HostEvents.layer(this),
      Layer.succeed(OverlayStack, this.#overlays),
      isWalletListFactory(wallets)
        ? WalletConnectorSource.layer(wallets)
        : WalletConnectorSource.defaultLayer,
      ...(window ? [Layer.succeed(HostWindow, window)] : []),
      ...externalNavigationLayers(
        window,
        Reflect.get(this, externalNavigationTestSeam)
      )
    );
    const root = Effect.runSync(
      BrowserHost.mountEffect(Root, { state }, this.#container, {
        // The page owns the document head.
        head: false,
        key: "yield-widget",
        onEmit: (event) => {
          switch (event._tag) {
            case "ChangedChainState":
              return this.#dispatch("yield-chain-state", {
                selectedChainId: event.selectedChainId,
                chainIds: event.chainIds,
              });
            case "Failed":
              return this.#dispatch("yield-error", { message: event.message });
            case "CompletedMountAnimation":
              return this.#dispatch("yield-mount-animation-complete", null);
            case "OpenedHelp":
              return this.#dispatch(
                "yield-track",
                trackEventDetail("Help modal opened", { modal: event.modal })
              );
          }
        },
        // The root itself failed: nothing of it can render the notice.
        fallback: (_failure, h) => {
          this.#dispatch("yield-error", {
            message: unexpectedFailure,
          });
          return unavailableNotice(h, { translator: standaloneTranslator() });
        },
      }).pipe(
        // The element is the application entry point for this mount.
        // @effect-diagnostics-next-line strictEffectProvide:off
        Effect.provide(services),
        Scope.provide(scope)
      )
    );
    this.#mounted = { scope, root };
  }

  #currentChainState(): ChainState | undefined {
    const model = this.#mounted?.root.model();
    return this.#state && model && chainStateOf(this.#state, model);
  }

  readonly #guardEscape = escapeGuard(this, this.#overlays);

  /**
   * The host's wallet without the removed bare-string results (spec §2): one
   * is a `yield-config-error`. A signature then fails; a sent transaction is
   * followed by its hash.
   */
  readonly #guardHostWallet = hostWalletGuard((issue) => {
    this.#dispatch("yield-config-error", { issues: [issue] });
    logIssues(
      Effect.logWarning("External provider resolved to a bare string"),
      "external_provider_bare_string_result",
      [issue]
    );
  });

  #unmount() {
    const mounted = this.#mounted;
    this.#mounted = undefined;
    this.#state = undefined;
    this.#host.reset();
    this.#seed = undefined;
    if (mounted) Effect.runFork(Scope.close(mounted.scope, Exit.void));
  }
}
