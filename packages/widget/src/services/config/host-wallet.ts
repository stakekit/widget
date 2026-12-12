import { Schema } from "effect";

import type { ConfigurationIssue } from "../../domain/host-events/contract.ts";
import type { WidgetConfig } from "./widget-config-model.ts";

type HostWallets = NonNullable<WidgetConfig["externalProviders"]>;

type HostWallet = HostWallets["provider"];

/**
 * The host wallet calls whose bare-string result this major removes (spec
 * §2), with the tagged result to resolve to instead.
 */
const taggedResults: Readonly<Record<string, string>> = {
  sendTransaction: '{ type: "success", txHash }',
  signMessage: '{ type: "success", signature }',
};

const isBareString = Schema.is(Schema.String);

/**
 * Guards the host's External Provider wallet (spec §2): a `sendTransaction`
 * or `signMessage` that resolves to a bare string, the 0.x success shape,
 * fails with an error naming the tagged result to return, and is reported
 * through `report` (`yield-config-error`). Every other call and result goes
 * to the host's wallet as it is. One guarded wallet per host wallet, so an
 * update with the same wallet changes nothing.
 */
export const hostWalletGuard = (
  report: (issue: ConfigurationIssue) => void
): ((configuration: WidgetConfig) => WidgetConfig) => {
  const handler: ProxyHandler<object> = {
    get: (target, property) => {
      const value: unknown = Reflect.get(target, property);
      if (typeof value !== "function") return value;
      // On the host's object, whose methods may read its private fields.
      const call = (...args: ReadonlyArray<unknown>): unknown =>
        Reflect.apply(value, target, args);
      const tagged =
        typeof property === "string" ? taggedResults[property] : undefined;
      if (tagged === undefined) return call;
      return (...args: ReadonlyArray<unknown>) =>
        Promise.resolve(call(...args)).then((result: unknown) => {
          if (!isBareString(result)) return result;
          const issue = {
            path: `externalProviders.provider.${String(property)}`,
            message: `resolved to a bare string; resolve to ${tagged} instead`,
          };
          report(issue);
          throw new Error(`${String(property)} ${issue.message}`);
        });
    },
  };
  // Each host wallet's guard, by the wallet type of its configuration.
  const plain = new WeakMap<
    Extract<HostWallets, { borrow: false }>["provider"],
    Extract<HostWallets, { borrow: false }>["provider"]
  >();
  const borrow = new WeakMap<
    Extract<HostWallets, { borrow: true }>["provider"],
    Extract<HostWallets, { borrow: true }>["provider"]
  >();
  const guard = <Wallet extends HostWallet>(
    guarded: WeakMap<Wallet, Wallet>,
    wallet: Wallet
  ): Wallet => {
    const known = guarded.get(wallet);
    if (known !== undefined) return known;
    const proxy = new Proxy<Wallet>(wallet, handler);
    guarded.set(wallet, proxy);
    return proxy;
  };
  return (configuration) => {
    const { externalProviders } = configuration;
    if (externalProviders === undefined) return configuration;
    // Per member, so each keeps its own wallet type.
    return {
      ...configuration,
      externalProviders: externalProviders.borrow
        ? {
            ...externalProviders,
            provider: guard(borrow, externalProviders.provider),
          }
        : {
            ...externalProviders,
            provider: guard(plain, externalProviders.provider),
          },
    };
  };
};
