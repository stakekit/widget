import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  type OnChanges,
  type SimpleChanges,
} from "@angular/core";
import {
  defineYieldWidget,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
  type YieldWidgetHelpType,
  yieldWidgetEvents,
} from "@stakekit/widget";

import { YieldWidgetBindings } from "./generated/yield-widget-bindings";

// Importing the wrapper defines <yield-widget> (on the server, where there is
// no `customElements`, it does nothing).
defineYieldWidget();

/**
 * `<yield-widget>` with typed inputs and outputs: each Host Configuration
 * field is an input set as the element property of the same name, and each
 * `yield-*` event an output emitting its `detail` (`yield-chain-state` is
 * `(chainState)`). Children keep their `slot` attribute, so
 * `slot="chain-picker"` and `slot="footer"` fill the element's slots. Export
 * it as `yieldWidget` to call `switchChain` and `openHelp`.
 */
@Directive({
  selector: "yield-widget",
  exportAs: "yieldWidget",
})
export class YieldWidgetDirective
  extends YieldWidgetBindings
  implements OnChanges
{
  /** The `<yield-widget>` element. */
  readonly element: YieldWidgetElement =
    inject<ElementRef<YieldWidgetElement>>(ElementRef).nativeElement;

  constructor() {
    super();
    const events = Object.entries(yieldWidgetEvents) as Array<
      [string, keyof YieldWidgetEventDetails]
    >;
    const listeners = events.map(([type, name]) => {
      const listener = (event: Event) => {
        this[name].emit((event as CustomEvent<never>).detail);
      };
      this.element.addEventListener(type, listener);
      return () => this.element.removeEventListener(type, listener);
    });
    inject(DestroyRef).onDestroy(() => {
      for (const remove of listeners) remove();
    });
  }

  // An input left unbound leaves its property alone; one bound and then
  // set to `undefined` clears it.
  ngOnChanges(changes: SimpleChanges): void {
    for (const [property, change] of Object.entries(changes)) {
      if (change.firstChange && change.currentValue === undefined) continue;
      Reflect.set(this.element, property, change.currentValue);
    }
  }

  /** Switches the connected wallet to `chainId`, one of `(chainState)`'s `chainIds`. */
  switchChain(chainId: number): void {
    this.element.switchChain(chainId);
  }

  /** Opens the widget's help dialog. */
  openHelp(type: YieldWidgetHelpType): void {
    this.element.openHelp(type);
  }
}
