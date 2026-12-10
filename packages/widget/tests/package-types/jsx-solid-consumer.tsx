/**
 * `@stakekit/widget/jsx/solid` in a Solid app: compiled by `check:package-types`
 * against the packed package and Solid.
 */
import type {} from "@stakekit/widget/jsx/solid";

export const Widget = () => (
  <yield-widget
    apiKey="api-key"
    layout="dashboard"
    class="widget"
    on:yield-chain-state={(event) => console.log(event.detail.selectedChainId)}
  >
    <button slot="footer" type="button">
      Contact support
    </button>
  </yield-widget>
);

// @ts-expect-error -- `layout` takes the layout names only.
export const WrongLayout = () => <yield-widget apiKey="k" layout="grid" />;
