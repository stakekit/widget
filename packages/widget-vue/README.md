# @stakekit/widget-vue

`<YieldWidget>`: the Yield.xyz widget (`<yield-widget>` from
[`@stakekit/widget`](https://www.npmjs.com/package/@stakekit/widget)) as a Vue 3 component, with typed props,
events, slots and methods. No `isCustomElement` compiler option needed.

```sh
pnpm add @stakekit/widget @stakekit/widget-vue
```

```vue
<script setup lang="ts">
import type { YieldWidgetEventDetails } from "@stakekit/widget";
import { YieldWidget } from "@stakekit/widget-vue";
import { useTemplateRef } from "vue";

const widget = useTemplateRef("widget");
const onChainState = (state: YieldWidgetEventDetails["chainState"]) => {
  console.log(state.selectedChainId, state.chainIds);
};
</script>

<template>
  <YieldWidget
    ref="widget"
    api-key="YOUR_API_KEY"
    layout="dashboard"
    :appearance="{ colorScheme: 'dark' }"
    hide-gas-fee
    @chain-state="onChainState"
    @track="(detail) => console.log(detail.event)"
  >
    <template #footer>
      <button type="button" @click="widget?.openHelp('getInTouch')">
        Contact support
      </button>
    </template>
  </YieldWidget>
</template>
```

- **Props**: every Host Configuration field (`YieldWidgetConfiguration`),
  in camelCase or kebab-case. Each is set as an element property when it is
  defined or changes; removing one sets the property to `undefined`. Boolean
  fields accept the bare attribute (`hide-gas-fee`).
- **Events**: each `yield-*` event without its prefix, emitted with the
  event's `detail`: `@track`, `@page-view`, `@mount-animation-complete`,
  `@chain-state`, `@config-error`, `@config-warning`, `@error`.
- **Slots**: `#chain-picker` and `#footer`, each rendered into the element's
  slot inside a `display: contents` box.
- **Template ref**: `switchChain(chainId)`, `openHelp(type)` and `element`,
  the rendered `<yield-widget>`.

The first `<YieldWidget>` to mount defines `<yield-widget>`, after setting
its properties. Server rendering (Nuxt) emits the bare tag with its slot
content; hydration sets the properties before the tag upgrades, and the
widget renders.

See the widget's `MIGRATION.md` (Vue section) for the full host example.
