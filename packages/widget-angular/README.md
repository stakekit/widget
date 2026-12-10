# @stakekit/widget-angular

The Yield widget in Angular: `YieldWidgetDirective`, a standalone directive on
the [`<yield-widget>`](https://www.npmjs.com/package/@stakekit/widget) custom
element with typed inputs, outputs and methods. Angular 17.3 or newer; strict
templates check every binding.

```sh
pnpm add @stakekit/widget @stakekit/widget-angular
```

```ts
import { Component, signal } from "@angular/core";
import type { YieldWidgetEventDetails } from "@stakekit/widget";
import { YieldWidgetDirective } from "@stakekit/widget-angular";

@Component({
  selector: "app-earn",
  imports: [YieldWidgetDirective],
  template: `
    <yield-widget
      #widget="yieldWidget"
      apiKey="YOUR_API_KEY"
      layout="dashboard"
      [appearance]="{ colorScheme: 'dark' }"
      (chainState)="chainState.set($event)"
      (track)="log($event.event)"
    >
      <button slot="footer" (click)="widget.openHelp('getInTouch')">
        Contact support
      </button>
    </yield-widget>
  `,
})
export class Earn {
  readonly chainState = signal<YieldWidgetEventDetails["chainState"] | null>(
    null
  );

  log(event: string) {
    console.log(event);
  }
}
```

- **Inputs**: one per Host Configuration field (`YieldWidgetConfiguration`),
  set as the element property of the same name, and required where the
  field is (`apiKey`). An input you don't bind leaves its property alone;
  binding `undefined` clears it.
- **Outputs**: one per `yield-*` event, emitting its `detail`: `(track)`,
  `(pageView)`, `(mountAnimationComplete)`, `(chainState)`, `(configError)`,
  `(configWarning)`, `(error)`.
- **Slots**: children with `slot="chain-picker"` or `slot="footer"`.
- **Methods**: `switchChain(chainId)` and `openHelp(type)` on the directive
  (`#widget="yieldWidget"`); `element` is the `<yield-widget>` itself.

The directive defines `<yield-widget>` once it has set its first inputs, so no
`CUSTOM_ELEMENTS_SCHEMA` or `@stakekit/widget/define` import is needed. With
server rendering the server emits the tag; hydration sets the inputs before
the tag upgrades, and the widget renders in the browser.

See `@stakekit/widget`'s `MIGRATION.md` for the configuration, events and
styling (`yield-widget::part(frame)`).
