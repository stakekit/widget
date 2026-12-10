<!--
  Type-checked by `svelte-check` (`lint`): the wrapper as a host writes it.
  Not rendered.
-->
<script lang="ts">
  import type {
    YieldWidgetElement,
    YieldWidgetEventDetails,
  } from "@stakekit/widget";
  import type { ComponentProps } from "svelte";

  import { YieldWidget } from "../../src/index.ts";

  type Props = ComponentProps<typeof YieldWidget>;

  let element = $state<YieldWidgetElement>();
  let widget = $state<ReturnType<typeof YieldWidget>>();
  let chainState = $state<YieldWidgetEventDetails["chainState"]>();

  // @ts-expect-error apiKey is required, as on the Host Configuration.
  const withoutApiKey: Props = {};
  // @ts-expect-error a property takes its configured type.
  const wrongLayout: Props = { apiKey: "key", layout: "wide" };
  // @ts-expect-error a callback receives the event's detail, not the event.
  const eventCallback: Props = { apiKey: "key", onTrack: (event: CustomEvent) => event };
  // @ts-expect-error callbacks are camelCase, as yieldWidgetEvents names them.
  const lowercase: Props = { apiKey: "key", onchainstate: () => {} };
  void [withoutApiKey, wrongLayout, eventCallback, lowercase];
</script>

<YieldWidget
  bind:this={widget}
  bind:element
  apiKey="key"
  layout="dashboard"
  appearance={{ colorScheme: "dark" }}
  class="widget"
  onChainState={(detail) => (chainState = detail)}
  onTrack={(detail) => console.log(detail.event, detail.properties)}
  onConfigWarning={({ path, message }) => console.warn(path, message)}
>
  {#snippet chainPicker()}
    <select
      value={chainState?.selectedChainId}
      onchange={(event) => widget?.switchChain(Number(event.currentTarget.value))}
    >
      {#each chainState?.chainIds ?? [] as chainId (chainId)}
        <option value={chainId}>{chainId}</option>
      {/each}
    </select>
  {/snippet}
  {#snippet footer()}
    <button type="button" onclick={() => element?.openHelp("getInTouch")}>
      Contact support
    </button>
  {/snippet}
</YieldWidget>
