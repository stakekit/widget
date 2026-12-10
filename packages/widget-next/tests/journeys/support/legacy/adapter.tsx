/**
 * The `journeys-legacy` adapter: renders the old package's `SKApp`
 * composition from `packages/widget/src` with React, compiled by the old
 * package's Vite config, and translates the `<yield-widget>` contract:
 *
 * - `yield-track`, `yield-page-view` ← `tracking`;
 *   `yield-mount-animation-complete` ← `onMountAnimationComplete`;
 * - the `footer` slot → `children`;
 * - `openHelp` → a click on a rendered `HelpModal`'s trigger;
 * - the `chain-picker` slot, `yield-chain-state` and `switchChain` → Zerion's
 *   `chainModal` render prop;
 * - Ledger Live mode from `?embed` on the document URL, read once at mount as
 *   `SKApp` reads it;
 * - `externalNavigations` → the page navigations the Widget starts away from
 *   the test page, cancelled and recorded through the Navigation API
 *   (`location.assign` is unforgeable in Chromium, so it cannot be spied).
 *
 * It renders source rather than the built `dist` because the journeys' mock
 * wallets reach the Widget through `WalletConnectorSource`, which `dist`
 * cannot take, and because `dist` bundles a `motion` the test setup cannot
 * reach. Deleted at cutover with React and `journeys-legacy`.
 */
import { RegistryProvider } from "@effect/atom-react";
import { MotionGlobalConfig } from "motion/react";
import { act, type ReactNode, useEffect } from "react";
import { createRoot } from "react-dom/client";

import { SKAppRegistryContent } from "../../../../../widget/src/App.tsx";
import { HelpModal } from "../../../../../widget/src/app/composition/help-modal.tsx";
import { WidgetConfigBoundaryAdapter } from "../../../../../widget/src/app/composition/providers/widget-config-binding.tsx";
import { WidgetErrorBoundary } from "../../../../../widget/src/app/composition/widget-error-boundary.tsx";
import { applicationRoutes } from "../../../../../widget/src/app/routes/application-routes.ts";
import type { SKAppProps } from "../../../../../widget/src/public-api/react-types.ts";
import { applicationRuntimeInitAtom } from "../../../../../widget/src/runtime/application-runtime-init.ts";
import { walletConnectorSourceRuntime } from "../../../../../widget/src/runtime/wallet-connector-source-runtime.ts";
import { isLedgerDappBrowserProvider } from "../../../../../widget/src/services/wallet/browser-environment.ts";
import { WalletConnectorSource } from "../../../../../widget/src/services/wallet/wallet-connector-source.ts";
import type {
  LayoutHook,
  MountOptions,
  WidgetAdapter,
  WidgetInstance,
} from "../adapter.ts";
import type {
  HelpTopic,
  WidgetConfig,
  WidgetEventDetail,
  WidgetEventName,
} from "../contract.ts";

declare global {
  // React reads it to decide whether updates must run inside `act`.
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

/** `act` as vitest-browser-react ran it for the old journeys. */
const inAct = async (work: () => void) => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => work());
  } finally {
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  }
};

/** Places host content the adapter does not own into React's tree. */
const HostContent = ({ node }: { readonly node: Node | undefined }) => (
  <div
    style={{ display: "contents" }}
    ref={(element) => {
      if (element && node) element.append(node);
    }}
  />
);

const helpTopics: ReadonlyArray<HelpTopic> = ["getInTouch", "whatIsStakeKit"];

type ChainModalArgs = Parameters<
  Extract<SKAppProps, { variant: "zerion" }>["chainModal"]
>[0];

/** Reports the chain state Zerion's `chainModal` receives as `yield-chain-state`. */
const ChainPicker = ({
  args: { selectedChainId, chainIds },
  node,
  report,
}: {
  readonly args: ChainModalArgs;
  readonly node: Node | undefined;
  readonly report: (detail: WidgetEventDetail["yield-chain-state"]) => void;
}) => {
  const chainKey = chainIds.join(",");
  // A block body: `report` returns `dispatchEvent`'s boolean, which React
  // would call as the effect's cleanup.
  useEffect(() => {
    report({ selectedChainId, chainIds: chainKey.split(",").map(Number) });
  }, [selectedChainId, chainKey, report]);
  // An empty slot renders nothing, as a `chainModal` returning `null` did.
  return node ? <HostContent node={node} /> : null;
};

const mount = async (
  initialConfig: WidgetConfig,
  options: MountOptions
): Promise<WidgetInstance> => {
  const element = document.createElement("div");
  for (const [name, listener] of Object.entries(options.listeners ?? {})) {
    element.addEventListener(name, listener as EventListener);
  }
  (options.container ?? document.body).append(element);
  const frame = () =>
    element.querySelector<HTMLElement>('[data-rk="widget-container"]');
  options.onInserted?.(frame);
  const root = createRoot(element);

  const dispatch = <Name extends WidgetEventName>(
    name: Name,
    detail: WidgetEventDetail[Name]
  ) => element.dispatchEvent(new CustomEvent(name, { detail }));
  const reportChainState = (detail: WidgetEventDetail["yield-chain-state"]) =>
    dispatch("yield-chain-state", detail);
  const chainPicker: { switchChain?: (chainId: number) => void } = {};
  const isLedgerLive = isLedgerDappBrowserProvider();
  const externalNavigations: Array<string> = [];
  const onNavigate = (event: NavigateEvent) => {
    if (new URL(event.destination.url).origin === window.location.origin) {
      return;
    }
    externalNavigations.push(event.destination.url);
    event.preventDefault();
  };
  navigation.addEventListener("navigate", onNavigate);

  const hostProps = (config: WidgetConfig): SKAppProps => {
    const shared = {
      ...config,
      // The old tracking names are the element's (04 maps the same tables).
      tracking: {
        trackEvent: (event: string, properties?: Record<string, unknown>) =>
          dispatch("yield-track", {
            event,
            properties: properties ?? {},
          } as WidgetEventDetail["yield-track"]),
        trackPageView: (page: string, properties?: Record<string, unknown>) =>
          dispatch("yield-page-view", {
            page,
            properties: properties ?? {},
          } as WidgetEventDetail["yield-page-view"]),
      },
      onMountAnimationComplete: () =>
        dispatch("yield-mount-animation-complete", null),
    };
    if (config.variant !== "zerion") return shared as SKAppProps;
    return {
      ...shared,
      variant: "zerion",
      chainModal: (args: ChainModalArgs) => {
        chainPicker.switchChain = args.onSwitchChain;
        return (
          <ChainPicker
            args={args}
            node={options.slots?.["chain-picker"]}
            report={reportChainState}
          />
        );
      },
    } as SKAppProps;
  };

  const render = (config: WidgetConfig): ReactNode => {
    const hostConfiguration = hostProps(config);
    return (
      <WidgetErrorBoundary hostConfiguration={hostConfiguration}>
        <RegistryProvider
          initialValues={[
            [
              applicationRuntimeInitAtom,
              {
                hostConfiguration,
                isLedgerLive,
                routes: applicationRoutes,
              },
            ],
            ...(options.wallets
              ? ([
                  [
                    walletConnectorSourceRuntime.layer,
                    WalletConnectorSource.layer(options.wallets),
                  ],
                ] as const)
              : []),
          ]}
        >
          <WidgetConfigBoundaryAdapter hostConfiguration={hostConfiguration}>
            <SKAppRegistryContent>
              <HostContent node={options.slots?.footer} />
              {helpTopics.map((topic) => (
                <HelpModal
                  key={topic}
                  modal={{ type: topic }}
                  customTrigger={
                    <button
                      type="button"
                      hidden
                      aria-label={`Open ${topic} help`}
                      data-legacy-help={topic}
                    />
                  }
                />
              ))}
            </SKAppRegistryContent>
          </WidgetConfigBoundaryAdapter>
        </RegistryProvider>
      </WidgetErrorBoundary>
    );
  };

  let config = initialConfig;
  await inAct(() => root.render(render(config)));

  const hook = (name: LayoutHook) =>
    element.querySelector(`[data-rk="${name}"]`);

  return {
    element,
    root: element,
    frame,
    hook,
    update: async (changes) => {
      config = { ...config, ...changes } as WidgetConfig;
      await inAct(() => root.render(render(config)));
    },
    openHelp: async (topic) => {
      const trigger = element.querySelector<HTMLElement>(
        `[data-legacy-help="${topic}"]`
      );
      if (trigger === null) throw new Error(`No ${topic} help trigger`);
      await inAct(() => trigger.click());
    },
    switchChain: async (chainId) => {
      const { switchChain } = chainPicker;
      if (switchChain === undefined) {
        throw new Error(
          "The legacy Widget switches chains only through Zerion's chainModal, which it has not rendered."
        );
      }
      await inAct(() => switchChain(chainId));
    },
    externalNavigations: () => [...externalNavigations],
    unmount: async () => {
      await inAct(() => root.unmount());
      navigation.removeEventListener("navigate", onNavigate);
      element.remove();
    },
  };
};

export const adapter: WidgetAdapter = {
  name: "legacy",
  mount,
  setAnimations: async (enabled) => {
    MotionGlobalConfig.skipAnimations = !enabled;
  },
};
