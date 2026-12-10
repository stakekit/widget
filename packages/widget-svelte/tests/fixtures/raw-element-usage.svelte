<!--
  Type-checked by `svelte-check` (`lint`): the raw element, typed by
  `@stakekit/widget-svelte/elements` (`src/elements.d.ts`), and rendered by
  `raw-element.svelte.test.ts`.
-->
<script lang="ts">
  import type { YieldWidgetElement } from "@stakekit/widget";

  let element = $state<YieldWidgetElement>();
  let selectedChainId = $state<number>();

  type Attributes = svelteHTML.IntrinsicElements["yield-widget"];
  // @ts-expect-error a property takes its configured type.
  const wrongApiKey: Attributes = { apiKey: 1 };
  const wrongDetail: Attributes = {
    // @ts-expect-error an event handler receives the typed CustomEvent.
    "onyield-chain-state": (event) => event.detail.missing,
  };
  void [wrongApiKey, wrongDetail];
</script>

<yield-widget
  bind:this={element}
  apiKey="key"
  layout="dashboard"
  appearance={{ colorScheme: "dark" }}
  onyield-chain-state={(event) => (selectedChainId = event.detail.selectedChainId)}
  onyield-config-error={(event) => console.error(event.detail.issues)}
>
  <button slot="footer" type="button" onclick={() => element?.openHelp("getInTouch")}>
    Contact support {selectedChainId}
  </button>
</yield-widget>
