import {
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  signal,
} from "@angular/core";
import {
  EvmChainIds,
  type SKAppearance,
  type SupportedSKChainIds,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";

import { demoWallet } from "./demo-wallet";

// Replaced at build time from `VITE_API_KEY` by `ng build --define`.
declare const SK_API_KEY: string;

type ChainState = YieldWidgetEventMap["yield-chain-state"]["detail"];

@Component({
  selector: "app-root",
  // <yield-widget> is a custom element: Angular binds its properties and
  // events as it does a native element's.
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <label>
      Wallet network
      <select (change)="selectNetwork(widget, $event)">
        @for (chainId of chainState()?.chainIds ?? []; track chainId) {
          <option
            [value]="chainId"
            [selected]="chainId === chainState()?.selectedChainId"
          >
            {{ chainId }}
          </option>
        }
      </select>
    </label>
    <yield-widget
      #widget
      [apiKey]="apiKey"
      layout="dashboard"
      [appearance]="appearance"
      [externalProviders]="wallet()"
      (yield-chain-state)="onChainState($event)"
      (yield-track)="log('track', $event)"
      (yield-page-view)="log('page view', $event)"
    >
      <button
        slot="footer"
        type="button"
        (click)="widget.openHelp('getInTouch')"
      >
        Contact support
      </button>
    </yield-widget>
  `,
})
export class App {
  readonly apiKey = SK_API_KEY;
  readonly appearance: SKAppearance = { colorScheme: "dark" };
  // The host wallet follows the chain the widget switches it to.
  private readonly walletChain = signal<SupportedSKChainIds>(
    EvmChainIds.Ethereum
  );
  readonly wallet = computed(() =>
    demoWallet(this.walletChain(), (chainId) => this.walletChain.set(chainId))
  );
  readonly chainState = signal<ChainState | null>(null);

  selectNetwork(widget: YieldWidgetElement, event: Event) {
    if (event.target instanceof HTMLSelectElement) {
      widget.switchChain(Number(event.target.value));
    }
  }

  onChainState(event: Event) {
    this.chainState.set(
      (event as YieldWidgetEventMap["yield-chain-state"]).detail
    );
  }

  log(label: string, event: Event) {
    console.log(label, (event as CustomEvent).detail);
  }
}
