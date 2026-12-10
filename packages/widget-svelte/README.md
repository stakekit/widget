# @stakekit/widget-svelte

The Yield widget (`<yield-widget>` from
[`@stakekit/widget`](https://www.npmjs.com/package/@stakekit/widget)) as a
Svelte 5 component.

```sh
pnpm add @stakekit/widget @stakekit/widget-svelte
```

```svelte
<script lang="ts">
  import type { YieldWidgetEventDetails } from "@stakekit/widget";
  import { YieldWidget } from "@stakekit/widget-svelte";

  let widget = $state<ReturnType<typeof YieldWidget>>();
  let chainState = $state<YieldWidgetEventDetails["chainState"]>();
</script>

<YieldWidget
  bind:this={widget}
  apiKey="YOUR_API_KEY"
  layout="dashboard"
  appearance={{ colorScheme: "dark" }}
  onchainstate={(detail) => (chainState = detail)}
  ontrack={(detail) => console.log(detail.event)}
>
  {#snippet footer()}
    <button type="button" onclick={() => widget?.openHelp("getInTouch")}>
      Contact support
    </button>
  {/snippet}
</YieldWidget>
```

- **Props**: every Host Configuration field, typed, written to the element as
  a property. A prop left out is never written; one that becomes `undefined`
  clears the property. Other attributes (`class`, `style`, `id`) go to the
  element.
- **Callbacks**: one per event, called with the event's `detail`: `ontrack`,
  `onpageview`, `onmountanimationcomplete`, `onchainstate`, `onconfigerror`,
  `onconfigwarning`, `onerror`.
- **Snippets**: `chainPicker` and `footer` fill the element's slots.
- **Methods**: `switchChain(chainId)` and `openHelp(type)` on the component
  (`bind:this`); `bind:element` gives the `<yield-widget>` element.

The first `<YieldWidget>` to mount defines `<yield-widget>`, after setting
its properties. A server render (SvelteKit) writes the bare tag; hydration
sets the properties before the tag upgrades, and the widget starts.

## The raw element

To use `<yield-widget>` directly, import `@stakekit/widget/define` and type
it in Svelte templates (properties, and `onyield-*` event attributes) from a
`.d.ts` file of your app, such as `src/app.d.ts`:

```ts
/// <reference types="@stakekit/widget-svelte/elements" />
```

See the widget's
[migration guide](https://github.com/stakekit/widget/blob/main/packages/widget/MIGRATION.md)
for the configuration, events and styling.
