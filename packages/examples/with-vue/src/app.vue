<script setup lang="ts">
import {
  EvmChainIds,
  type SupportedSKChainIds,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
import { YieldWidget } from "@stakekit/widget-vue";
import { computed, ref, useTemplateRef } from "vue";

import { demoWallet } from "./demo-wallet.ts";

const apiKey = import.meta.env.VITE_API_KEY ?? "";
const widget = useTemplateRef("widget");
const walletChain = ref<SupportedSKChainIds>(EvmChainIds.Ethereum);
const chainState = ref<YieldWidgetEventDetails["chainState"] | null>(null);
// The host wallet follows the chain the widget switches it to.
const wallet = computed(() =>
  demoWallet(walletChain.value, (chainId) => {
    walletChain.value = chainId;
  })
);

const selectNetwork = (event: Event) => {
  if (event.target instanceof HTMLSelectElement) {
    widget.value?.switchChain(Number(event.target.value));
  }
};
</script>

<template>
  <main>
    <label>
      Wallet network
      <select
        :value="chainState?.selectedChainId ?? ''"
        @change="selectNetwork"
      >
        <option
          v-for="chainId in chainState?.chainIds ?? []"
          :key="chainId"
          :value="chainId"
        >
          {{ chainId }}
        </option>
      </select>
    </label>
    <YieldWidget
      ref="widget"
      :api-key="apiKey"
      layout="dashboard"
      :appearance="{ colorScheme: 'dark' }"
      :external-providers="wallet"
      @chain-state="chainState = $event"
      @track="console.log('track', $event)"
      @page-view="console.log('page view', $event)"
    >
      <template #footer>
        <button type="button" @click="widget?.openHelp('getInTouch')">
          Contact support
        </button>
      </template>
    </YieldWidget>
  </main>
</template>
