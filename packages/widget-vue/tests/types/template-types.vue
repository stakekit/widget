<!--
  Type test, checked by `vue-tsc` in `lint`: templates get typed props,
  events, slots and the template ref. Each `@vue-expect-error` fails the
  check when the line below it stops being an error.
-->
<script setup lang="ts">
import type { YieldWidgetEventDetails } from "@stakekit/widget";
import { useTemplateRef } from "vue";

import { YieldWidget } from "../../src/index.ts";

const widget = useTemplateRef("widget");

const onChainState = (detail: YieldWidgetEventDetails["chainState"]) => {
  widget.value?.switchChain(detail.selectedChainId);
  // @ts-expect-error switchChain takes a chain ID number.
  widget.value?.switchChain(String(detail.selectedChainId));
};
const onTrack = (detail: YieldWidgetEventDetails["track"]) => detail.event;
const takeString = (value: string) => value;
</script>

<template>
  <YieldWidget
    ref="widget"
    api-key="key"
    layout="dashboard"
    :appearance="{ colorScheme: 'dark' }"
    hide-gas-fee
    @chain-state="onChainState"
    @track="onTrack"
    @config-error="(detail) => detail.issues.map((issue) => issue.path)"
  >
    <template #chain-picker>
      <select aria-label="Network" />
    </template>
    <template #footer>
      <button type="button" @click="widget?.openHelp('getInTouch')">
        Contact support
      </button>
    </template>
  </YieldWidget>

  <!-- @vue-expect-error `layout` rejects a layout the widget does not have. -->
  <YieldWidget api-key="key" layout="sideways" />

  <!-- @vue-expect-error `apiKey` is required. -->
  <YieldWidget />

  <!-- @vue-expect-error `chainState`'s detail is not a string. -->
  <YieldWidget api-key="key" @chain-state="takeString" />

  <!-- @vue-expect-error openHelp takes a help type. -->
  <button type="button" @click="widget?.openHelp('faq')" />
</template>
