import { createStorage } from "@wagmi/core";
import type { Address, EIP1193Provider } from "viem";

/** wagmi's storage on one page, which outlives a config as a reload does. */
export const makePage = () => {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: createStorage({
      storage: {
        getItem: (key) => entries.get(key) ?? null,
        removeItem: (key) => void entries.delete(key),
        setItem: (key, value) => void entries.set(key, value),
      },
    }),
  };
};

/**
 * An injected EVM extension that approved this site. `silence` leaves a
 * method unanswered until the returned function is called.
 */
export const makeFakeExtension = ({
  accounts,
  chainId = 1,
}: {
  readonly accounts: ReadonlyArray<Address>;
  readonly chainId?: number;
}) => {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const silenced = new Map<string, Promise<void>>();
  const requests: Array<string> = [];
  let currentChainId = chainId;
  const emit = (event: string, value: unknown) => {
    for (const listener of Array.from(listeners.get(event) ?? []))
      listener(value);
  };
  const provider = {
    on: (event: string, listener: (value: unknown) => void) => {
      listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
    },
    removeListener: (event: string, listener: (value: unknown) => void) => {
      listeners.get(event)?.delete(listener);
    },
    request: async ({
      method,
      params,
    }: {
      readonly method: string;
      readonly params?: ReadonlyArray<{ readonly chainId: string }>;
    }) => {
      requests.push(method);
      await silenced.get(method);
      switch (method) {
        case "eth_accounts":
        case "eth_requestAccounts":
          return accounts;
        case "eth_chainId":
          return `0x${currentChainId.toString(16)}`;
        case "wallet_requestPermissions":
        case "wallet_revokePermissions":
          return [];
        case "wallet_switchEthereumChain":
          currentChainId = Number(params?.[0]?.chainId);
          emit("chainChanged", params?.[0]?.chainId);
          return null;
        default:
          throw new Error(`Unexpected provider request: ${method}`);
      }
    },
  } as unknown as EIP1193Provider;
  return {
    provider,
    /** Every method asked for, in order. */
    requests,
    emit,
    /** How many listeners are attached now. */
    listeners: () =>
      Array.from(listeners.values()).reduce((sum, { size }) => sum + size, 0),
    silence: (method: string) => {
      const answer = Promise.withResolvers<void>();
      silenced.set(method, answer.promise);
      return () => {
        silenced.delete(method);
        answer.resolve();
      };
    },
  };
};

export type FakeExtension = ReturnType<typeof makeFakeExtension>;
