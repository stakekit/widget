import type {
  SKBorrowWallet,
  SKRawWallet,
  SKWallet,
} from "../../src/public-api/types.ts";
import type {
  ExternalProviderSnapshot,
  RawExternalProviderSnapshot,
} from "../../src/services/config/external-provider-snapshot.ts";

/** A host wallet in which the user declines every request. */
export const decliningHostWallet: SKWallet = {
  sendTransaction: async () => ({ type: "cancelled" }),
  signMessage: async () => ({ type: "cancelled" }),
  switchChain: async () => {},
};

/** A raw host wallet in which the user declines every request. */
export const decliningRawWallet: SKRawWallet = {
  sendTransaction: async () => ({ type: "cancelled" }),
  switchNetwork: async () => {},
};

/** A disconnected `generic` host, as the Widget Configuration holds it. */
export const genericHost = (
  provider: SKWallet = decliningHostWallet
): ExternalProviderSnapshot => ({
  type: "generic",
  borrow: false,
  currentAddress: "",
  provider,
});

/** A disconnected Raw External Provider, as the Widget Configuration holds it. */
export const rawHost = (
  provider: Partial<SKRawWallet> = {}
): RawExternalProviderSnapshot => ({
  type: "raw",
  borrow: false,
  currentAddress: "",
  provider: { ...decliningRawWallet, ...provider },
});

/** Prototype methods and a private field make a lost wallet receiver observable. */
export class InstanceWallet implements SKBorrowWallet {
  readonly #chains: Array<number> = [];

  async sendTransaction() {
    return { type: "cancelled" } as const;
  }
  async signMessage() {
    return { type: "cancelled" } as const;
  }
  async switchChain(chainId: number) {
    this.#chains.push(chainId);
  }
  async signTypedData() {
    return { type: "cancelled" } as const;
  }
  async sendBorrowTransaction() {
    return { type: "cancelled" } as const;
  }
  get chains(): ReadonlyArray<number> {
    return this.#chains;
  }
}
