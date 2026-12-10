import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  type OnChanges,
  type OnInit,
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

/**
 * `<yield-widget>` with typed inputs and outputs: each Host Configuration
 * field is an input set as the element property of the same name, and each
 * `yield-*` event an output emitting its `detail` (`yield-chain-state` is
 * `(chainState)`). Children keep their `slot` attribute, so
 * `slot="chain-picker"` and `slot="footer"` fill the element's slots. Export
 * it as `yieldWidget` to call `switchChain` and `openHelp`. The first
 * directive to initialize defines the element, once its inputs are set.
 */
@Directive({
  selector: "yield-widget",
  exportAs: "yieldWidget",
})
export class YieldWidgetDirective
  extends YieldWidgetBindings
  implements OnChanges, OnInit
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

  // Defines <yield-widget> after the first `ngOnChanges` set its properties.
  // A server-rendered tag upgrades when the element is defined and checks
  // its configuration then, so defining it on import would check the bare
  // tag before hydration set anything.
  ngOnInit(): void {
    defineYieldWidget();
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
