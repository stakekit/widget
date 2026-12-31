import { Equal, Schema } from "effect";
import { memoize } from "effect/Function";

import type { ConfigurationIssue } from "../../domain/host-events/contract.ts";
import type { WidgetConfig } from "./widget-config-model.ts";

type HostWallet = NonNullable<WidgetConfig["externalProviders"]>["provider"];

/** What a host wallet call resolves to: a kind, and its tagged shape. */
type TaggedResult = Readonly<{
  kind: "signature" | "transaction";
  shape: string;
}>;

const transaction: TaggedResult = {
  kind: "transaction",
  shape: '{ type: "success", txHash }',
};

/**
 * The host wallet calls whose bare-string result this major removes (spec
 * §2), with the tagged result to resolve to instead.
 */
const taggedResults: Readonly<Record<string, TaggedResult>> = {
  sendBorrowTransaction: transaction,
  sendTransaction: transaction,
  signMessage: {
    kind: "signature",
    shape: '{ type: "success", signature }',
  },
};

const isBareString = Schema.is(Schema.String);

/**
 * Guards the host's External Provider wallet (spec §2): a call that resolves
 * to a bare string, the 0.x success shape, is reported through `report`
 * (`yield-config-error`), naming the tagged result to return. A signature
 * fails with that error; a transaction is sent by then, so its string goes on
 * as the hash. Every other call and result goes to the host's wallet as it
 * is. One guarded wallet per host wallet, compared by reference, so only an
 * update with another wallet is a change.
 */
export const hostWalletGuard = (
  report: (issue: ConfigurationIssue) => void
): ((configuration: WidgetConfig) => WidgetConfig) => {
  const handler = (wallet: object): ProxyHandler<object> => ({
    has: (_, property) => Reflect.has(wallet, property),
    get: (_, property) => {
      const value: unknown = Reflect.get(wallet, property);
      if (typeof value !== "function") return value;
      // On the host's object, whose methods may read its private fields.
      const call = (...args: ReadonlyArray<unknown>): unknown =>
        Reflect.apply(value, wallet, args);
      const tagged =
        typeof property === "string" ? taggedResults[property] : undefined;
      if (tagged === undefined) return call;
      return (...args: ReadonlyArray<unknown>) =>
        Promise.resolve(call(...args)).then((result: unknown) => {
          if (!isBareString(result)) return result;
          const issue = {
            path: `externalProviders.provider.${String(property)}`,
            message: `resolved to a bare string; resolve to ${tagged.shape} instead`,
          };
          report(issue);
          if (tagged.kind === "transaction") {
            return { type: "success", txHash: result };
          }
          throw new Error(`${String(property)} ${issue.message}`);
        });
    },
  });
  const guard = <Wallet extends HostWallet>(wallet: Wallet) =>
    Equal.byReferenceUnsafe(
      // Not over the wallet: a proxy must return a frozen target's own methods.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the handler answers every read from `wallet`.
      new Proxy<Wallet>({} as Wallet, handler(wallet))
    );
  const guardPlain = memoize(guard);
  const guardBorrow = memoize(guard);
  return (configuration) => {
    const { externalProviders } = configuration;
    if (externalProviders === undefined) return configuration;
    // Per member, so each keeps its own wallet type.
    return {
      ...configuration,
      externalProviders: externalProviders.borrow
        ? {
            ...externalProviders,
            provider: guardBorrow(externalProviders.provider),
          }
        : {
            ...externalProviders,
            provider: guardPlain(externalProviders.provider),
          },
    };
  };
};
