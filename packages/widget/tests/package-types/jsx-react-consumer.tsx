import type { YieldWidgetElement } from "@stakekit/widget";
/**
 * `@stakekit/widget/jsx` in a React 19 app: compiled by `check:package-types`
 * against the packed package and @types/react, 19 and 18.
 */
import type {} from "@stakekit/widget/jsx";
import { useRef } from "react";

export const Widget = () => {
  const widget = useRef<YieldWidgetElement>(null);
  return (
    <yield-widget
      ref={widget}
      apiKey="api-key"
      layout="dashboard"
      appearance={{ colorScheme: "dark" }}
      className="widget"
      onyield-chain-state={(event) => {
        widget.current?.switchChain(event.detail.chainIds[0] ?? 1);
      }}
      onyield-track={(event) => console.log(event.detail.event)}
    >
      <button slot="footer" type="button">
        Contact support
      </button>
    </yield-widget>
  );
};

// @ts-expect-error -- `layout` takes the layout names only.
export const WrongLayout = () => <yield-widget apiKey="k" layout="grid" />;
