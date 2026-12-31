import {
  EvmChainIds,
  type SKExternalProviders,
  type SupportedSKChainIds,
} from "@stakekit/widget";

const supportedChainIds: Array<SupportedSKChainIds> = [
  EvmChainIds.Ethereum,
  EvmChainIds.Optimism,
];

const refuse = () =>
  Promise.reject(new Error("The demo wallet does not sign."));

/**
 * A read-only host wallet on Ethereum and Optimism, passed as
 * `externalProviders`: the widget shows it as the connected wallet and asks
 * it to switch chains. Replace it with your wallet's adapter.
 */
export const demoWallet = (
  currentChain: SupportedSKChainIds,
  onSwitchChain: (chainId: SupportedSKChainIds) => void
): SKExternalProviders => ({
  type: "generic",
  currentAddress: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
  currentChain,
  supportedChainIds,
  provider: {
    switchChain: async (chainId) => {
      const chain = supportedChainIds.find((id) => id === chainId);
      if (chain === undefined) {
        throw new Error(`The demo wallet cannot switch to chain ${chainId}.`);
      }
      onSwitchChain(chain);
    },
    signMessage: refuse,
    sendTransaction: refuse,
  },
});
