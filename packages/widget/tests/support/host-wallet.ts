import type { SKBorrowWallet, SKWallet } from "../../src/public-api/types.ts";

/** A host wallet in which the user declines every request. */
export const decliningHostWallet: SKWallet = {
  sendTransaction: async () => ({ type: "cancelled" }),
  signMessage: async () => ({ type: "cancelled" }),
  switchChain: async () => {},
};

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
