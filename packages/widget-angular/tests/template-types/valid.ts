/**
 * The README's host, plus an input of each kind: it must compile under strict
 * templates.
 */
import { Component, signal } from "@angular/core";
import type {
  SupportedSKChainIds,
  YieldWidgetEventDetails,
} from "@stakekit/widget";

import { YieldWidgetDirective } from "../../src/public-api";

@Component({
  selector: "app-earn",
  imports: [YieldWidgetDirective],
  template: `
    <yield-widget
      #widget="yieldWidget"
      apiKey="YOUR_API_KEY"
      layout="dashboard"
      [appearance]="{ colorScheme: 'dark' }"
      [hideGasFee]="true"
      [initialChain]="chain()"
      [mapWalletFn]="undefined"
      (chainState)="chainState.set($event)"
      (track)="log($event.event)"
      (error)="log($event.message)"
    >
      <span slot="chain-picker">{{ chainState()?.selectedChainId }}</span>
      <button slot="footer" (click)="widget.openHelp('getInTouch')">
        Contact support
      </button>
      <button (click)="widget.switchChain(10)">Optimism</button>
    </yield-widget>
  `,
})
export class Earn {
  readonly chain = signal<SupportedSKChainIds | undefined>(undefined);
  readonly chainState = signal<YieldWidgetEventDetails["chainState"] | null>(
    null
  );

  log(event: string) {
    console.log(event);
  }
}
