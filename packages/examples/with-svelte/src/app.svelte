<script lang="ts">
  import {
    EvmChainIds,
    type SupportedSKChainIds,
    type YieldWidgetEventDetails,
  } from "@stakekit/widget";
  // Importing the component defines <yield-widget>.
  import { YieldWidget } from "@stakekit/widget-svelte";

  import { demoWallet } from "./demo-wallet.ts";

  let widget = $state<ReturnType<typeof YieldWidget>>();
  let walletChain = $state<SupportedSKChainIds>(EvmChainIds.Ethereum);
  let chainState = $state<YieldWidgetEventDetails["chainState"]>();
  // The host wallet follows the chain the widget switches it to.
  const wallet = $derived(
    demoWallet(walletChain, (chainId) => {
      walletChain = chainId;
    })
  );
</script>

<main>
  <label>
    Wallet network
    <select
      value={chainState?.selectedChainId ?? ""}
      onchange={(event) =>
        widget?.switchChain(Number(event.currentTarget.value))}
    >
      {#each chainState?.chainIds ?? [] as chainId (chainId)}
        <option value={chainId}>{chainId}</option>
      {/each}
    </select>
  </label>
  <YieldWidget
    bind:this={widget}
    apiKey={import.meta.env.VITE_API_KEY ?? ""}
    layout="dashboard"
    appearance={{ colorScheme: "dark" }}
    externalProviders={wallet}
    onchainstate={(detail) => (chainState = detail)}
    ontrack={(detail) => console.log("track", detail)}
    onpageview={(detail) => console.log("page view", detail)}
  >
    {#snippet footer()}
      <button type="button" onclick={() => widget?.openHelp("getInTouch")}>
        Contact support
      </button>
    {/snippet}
  </YieldWidget>
</main>
