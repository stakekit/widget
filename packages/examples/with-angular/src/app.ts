import { Component, computed, signal } from "@angular/core";
import {
  EvmChainIds,
  type SKAppearance,
  type SupportedSKChainIds,
  type YieldWidgetEventDetails,
} from "@stakekit/widget";
// Importing the directive defines <yield-widget>.
import { YieldWidgetDirective } from "@stakekit/widget-angular";

import { demoWallet } from "./demo-wallet";

// Replaced at build time from `VITE_API_KEY` by `ng build --define`.
declare const SK_API_KEY: string;

@Component({
  selector: "app-root",
  imports: [YieldWidgetDirective],
  template: `
    <label>
      Wallet network
      <select #network (change)="widget.switchChain(+network.value)">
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
      #widget="yieldWidget"
      [apiKey]="apiKey"
      layout="dashboard"
      [appearance]="appearance"
      [externalProviders]="wallet()"
      (chainState)="chainState.set($event)"
      (track)="log('track', $event)"
      (pageView)="log('page view', $event)"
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
  readonly chainState = signal<YieldWidgetEventDetails["chainState"] | null>(
    null
  );

  log(label: string, detail: unknown) {
    console.log(label, detail);
  }
}
