/**
 * A React 19 host's TSX against the packed package without
 * `@stakekit/widget/react`: compiled by `check:package-types` beside
 * `react-consumer.tsx`. The root and `/define` leave React's JSX unchanged.
 */
import "@stakekit/widget/define";
import { EvmChainIds } from "@stakekit/widget";

export const Unopted = () => (
  // @ts-expect-error Without the opt-in entry React's JSX has no element.
  <yield-widget apiKey="key" initialChain={EvmChainIds.Ethereum} />
);
