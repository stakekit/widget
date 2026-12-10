# @stakekit/widget-react

The Yield.xyz widget (`<yield-widget>` from `@stakekit/widget`) as a React
component, for React 18 and 19.

```sh
pnpm add @stakekit/widget @stakekit/widget-react
```

```tsx
import type { YieldWidgetElement } from "@stakekit/widget";
import { YieldWidget } from "@stakekit/widget-react";
import { useRef } from "react";

export const Earn = () => {
  const widget = useRef<YieldWidgetElement>(null);
  return (
    <YieldWidget
      ref={widget}
      apiKey="your-api-key"
      layout="dashboard"
      appearance={{ colorScheme: "dark" }}
      onChainState={({ selectedChainId, chainIds }) => {
        console.log(selectedChainId, chainIds);
      }}
      onTrack={({ event, properties }) => console.log(event, properties)}
      footer={
        <button
          type="button"
          onClick={() => widget.current?.openHelp("getInTouch")}
        >
          Contact support
        </button>
      }
    />
  );
};
```

- **Props.** Every Host Configuration field (`YieldWidgetConfiguration`) is
  a prop, set as the element's property when it changes. Removing a prop sets
  its property to `undefined`. `className`, `style`, `id` and other HTML
  attributes go to the element.
- **Events.** Each `yield-*` event is an `on<Event>` callback that receives
  the event's `detail`: `onTrack`, `onPageView`, `onMountAnimationComplete`,
  `onChainState`, `onConfigError`, `onConfigWarning`, `onError`.
- **Slots.** `chainPicker` and `footer` render into the element's
  `chain-picker` and `footer` slots.
- **Methods.** The ref is the `<yield-widget>` element: call
  `switchChain(chainId)` and `openHelp(type)` on it.
- **Definition and server rendering.** Importing the package defines
  `<yield-widget>`. The module is a client component (`"use client"`), and it
  renders nothing on the server: in Next.js, render `<YieldWidget>` from any
  client component, without `next/dynamic`. The element appears after
  hydration.

See `@stakekit/widget`'s `MIGRATION.md` for what each field and event does.
