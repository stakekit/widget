import {
  type CreateConnectorFn,
  injected,
  type InjectedParameters,
} from "@wagmi/core";

import { asWidgetConnector } from "../wallet-signer.ts";

const extensions = new WeakMap<object, object>();

/**
 * The extension behind a provider that `injectedConnector` made, else the
 * provider itself. Connectors reach one extension through objects of their own.
 */
export const sharedProvider = (provider: unknown) =>
  (typeof provider === "object" && provider !== null
    ? extensions.get(provider)
    : undefined) ?? provider;

/**
 * wagmi's connector for an extension, able to stop listening to it. wagmi
 * adds listeners as the connector is set up and connects and never removes
 * them all, so the connector reaches the extension through an object that
 * keeps count.
 */
export const injectedConnector =
  (parameters: InjectedParameters) =>
  (config: Parameters<CreateConnectorFn>[0]) => {
    const connector = injected(parameters)(config);
    type Provider = NonNullable<
      Awaited<ReturnType<(typeof connector)["getProvider"]>>
    >;
    const attached = new Set<() => void>();
    const tracked = new WeakMap<Provider, Provider>();
    let released = false;

    const track = (provider: Provider): Provider => {
      const known = tracked.get(provider);
      if (known) return known;
      const detachers = new Map<unknown, () => void>();
      const tracking: Provider = {
        get request() {
          return provider.request.bind(provider);
        },
        on: (event, listener) => {
          // A setup or connect can still be running when the Widget ends.
          if (released) return;
          provider.on(event, listener);
          const detach = () => {
            provider.removeListener(event, listener);
            detachers.delete(listener);
            attached.delete(detach);
          };
          detachers.set(listener, detach);
          attached.add(detach);
        },
        removeListener: (_event, listener) => detachers.get(listener)?.(),
      };
      tracked.set(provider, tracking);
      extensions.set(tracking, provider);
      return tracking;
    };

    const releaseListeners = () => {
      released = true;
      for (const detach of Array.from(attached)) detach();
    };

    return {
      ...connector,
      async getProvider() {
        const provider = await connector.getProvider();
        return provider && track(provider);
      },
      releaseListeners,
      ...asWidgetConnector({ signer: null, releaseListeners }),
    };
  };
