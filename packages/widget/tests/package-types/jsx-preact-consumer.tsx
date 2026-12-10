/**
 * `@stakekit/widget/jsx/preact` in a Preact app: compiled by `check:package-types`
 * against the packed package and Preact.
 */
import type {} from "@stakekit/widget/jsx/preact";

export const Widget = () => (
  <yield-widget
    apiKey="api-key"
    layout="dashboard"
    class="widget"
    onyield-chain-state={(event) => console.log(event.detail.selectedChainId)}
  >
    <button slot="footer" type="button">
      Contact support
    </button>
  </yield-widget>
);

// @ts-expect-error -- `layout` takes the layout names only.
export const WrongLayout = () => <yield-widget apiKey="k" layout="grid" />;
