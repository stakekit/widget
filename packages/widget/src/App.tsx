import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { type PropsWithChildren, useState } from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router/dom";

import { ApplicationRouteContentProvider } from "./app/composition/application-route-content";
import { preloadImages } from "./app/composition/preload-images";
import { Providers } from "./app/composition/providers";
import { SKAtomRegistryProvider } from "./app/composition/providers/atom-runtime";
import { StandaloneWidgetUnavailable } from "./app/composition/standalone-widget-unavailable";
import { WidgetErrorBoundary } from "./app/composition/widget-error-boundary";
import { CompactRoutes } from "./app/layouts/compact/compact-routes";
import { DashboardRoutes } from "./app/layouts/dashboard/dashboard-routes";
import { LayoutAppContainer } from "./app/layouts/layout-app-container";
import { applicationRoutes } from "./app/routes/application-routes";
import { useApplicationRouteEffects } from "./app/routes/ui/use-application-route-effects";
import { applicationRouterAtom } from "./app/runtime/application-router";
import {
  walletEnabledNetworksResultAtom,
  walletExternalProviderChainsEnabledResultAtom,
  walletLedgerLiveUpdateRequiredResultAtom,
} from "./features/wallet/index";
import { useWidgetConfig } from "./features/widget-configuration/index";
import {
  LedgerLiveUpdateRequired,
  NetworkNotSupported,
  NoEnabledYields,
} from "./features/widget-shell/composition";
import { useUnderMaintenance } from "./features/widget-shell/index";
import { UnderMaintenance } from "./features/widget-shell/views";
import type { SKAppProps } from "./public-api/react-types";
import type { BundledSKWidgetProps } from "./public-api/types";
import { rejectedWidgetConfigAtom } from "./runtime/widget-config";
import { isLedgerDappBrowserProvider } from "./services/wallet/browser-environment";

preloadImages();

/** The Widget once admitted: its notices, routes and route effects. */
const AdmittedApp = () => {
  const layout = useWidgetConfig("layout");
  const enabledNetworks = useAtomValue(walletEnabledNetworksResultAtom);
  const externalProviderChainsEnabled = useAtomValue(
    walletExternalProviderChainsEnabledResultAtom
  );
  const underMaintenance = useUnderMaintenance();
  const noEnabledYields =
    AsyncResult.isSuccess(enabledNetworks) && enabledNetworks.value.size === 0;
  const networkNotSupported =
    AsyncResult.isSuccess(externalProviderChainsEnabled) &&
    !externalProviderChainsEnabled.value;

  useApplicationRouteEffects();

  if (noEnabledYields && !underMaintenance) return <NoEnabledYields />;
  if (networkNotSupported && !underMaintenance) return <NetworkNotSupported />;

  const routeContent = (() => {
    if (underMaintenance) return <UnderMaintenance />;
    return layout === "Dashboard" ? <DashboardRoutes /> : <CompactRoutes />;
  })();

  return routeContent;
};

/**
 * Inside Ledger Live nothing mounts, routes and deep links included, until
 * the Ledger Live version check settles; a Ledger Live too old for the
 * Widget gets the update notice instead.
 */
const LedgerLiveAdmission = () => {
  const updateRequired = useAtomValue(walletLedgerLiveUpdateRequiredResultAtom);

  if (AsyncResult.isInitial(updateRequired)) return null;
  if (AsyncResult.isSuccess(updateRequired) && updateRequired.value) {
    return <LedgerLiveUpdateRequired />;
  }
  return <AdmittedApp />;
};

const App = () =>
  useWidgetConfig("isLedgerLive") ? <LedgerLiveAdmission /> : <AdmittedApp />;

const Root = () => (
  <Providers>
    <App />
  </Providers>
);

const SKAppRouter = () => {
  const layout = useWidgetConfig("layout");
  const router = useAtomValue(applicationRouterAtom);

  return (
    <ApplicationRouteContentProvider value={<Root />}>
      <LayoutAppContainer layout={layout}>
        <RouterProvider router={router} />
      </LayoutAppContainer>
    </ApplicationRouteContentProvider>
  );
};

export const SKAppRegistryContent = ({ children }: PropsWithChildren) => {
  const rejectedConfig = useAtomValue(rejectedWidgetConfigAtom);

  return (
    <>
      {rejectedConfig ? (
        <StandaloneWidgetUnavailable presentation={rejectedConfig} />
      ) : (
        <SKAppRouter />
      )}
      {children}
    </>
  );
};

const SKAppProductionContent = ({
  children,
  ...hostConfiguration
}: SKAppProps) => {
  const [isLedgerDappBrowser] = useState(isLedgerDappBrowserProvider);

  return (
    <WidgetErrorBoundary hostConfiguration={hostConfiguration}>
      <SKAtomRegistryProvider
        hostConfiguration={hostConfiguration}
        isLedgerLive={isLedgerDappBrowser}
        routes={applicationRoutes}
      >
        <SKAppRegistryContent>{children}</SKAppRegistryContent>
      </SKAtomRegistryProvider>
    </WidgetErrorBoundary>
  );
};

export const SKApp = ({ children, ...hostConfiguration }: SKAppProps) => (
  <SKAppProductionContent {...hostConfiguration}>
    {children}
  </SKAppProductionContent>
);

export interface RenderedSKWidget {
  rerender: (newProps: BundledSKWidgetProps) => void;
  unmount: () => void;
}

export const renderSKWidget = ({
  container,
  ...rest
}: BundledSKWidgetProps & {
  readonly container: Parameters<typeof ReactDOM.createRoot>[0];
}): RenderedSKWidget => {
  const root = ReactDOM.createRoot(container);
  let currentProps = rest;
  let unmounted = false;
  const render = () =>
    root.render(<SKAppProductionContent {...currentProps} />);

  render();

  return {
    rerender: (newProps: BundledSKWidgetProps) => {
      if (unmounted) return;
      currentProps = newProps;
      render();
    },
    unmount: () => {
      if (unmounted) return;

      unmounted = true;
      root.unmount();
    },
  };
};
