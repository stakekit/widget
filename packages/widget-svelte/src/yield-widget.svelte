<script module lang="ts">
  import {
    defineYieldWidget,
    type YieldWidgetHelpType,
    yieldWidgetEvents,
    yieldWidgetProperties,
  } from "@stakekit/widget";

  import {
    callbackName,
    type YieldWidgetHTMLAttributes,
    type YieldWidgetProps,
  } from "./props.js";

  const callbacks = Object.entries(yieldWidgetEvents).map(
    ([type, name]) => [type, callbackName(name)] as const
  );
  const ownProps = new Set<string>([
    ...yieldWidgetProperties,
    ...callbacks.map(([, name]) => name),
  ]);

  /** The props that are neither configuration nor callbacks: attributes. */
  const attributesOf = (props: object): YieldWidgetHTMLAttributes =>
    Object.fromEntries(
      Object.entries(props).filter(([key]) => !ownProps.has(key))
    );
</script>

<script lang="ts">
  let {
    element = $bindable(),
    chainPicker,
    footer,
    ...rest
  }: YieldWidgetProps = $props();

  const attributes = $derived(attributesOf(rest));

  // One effect per property: a changed prop writes only its own property. A
  // prop that was never defined is never written, so the element keeps
  // reading its attribute.
  for (const property of yieldWidgetProperties) {
    $effect(() => {
      const value: unknown = rest[property];
      if (element === undefined) return;
      if (value === undefined && element[property] === undefined) return;
      Reflect.set(element, property, value);
    });
  }

  // Each callback is read when its event fires, so a new callback needs no
  // new listener.
  $effect(() => {
    const node = element;
    if (node === undefined) return;
    const listeners = callbacks.map(([type, name]) => {
      const listener = (event: Event) => {
        const callback: unknown = Reflect.get(rest, name);
        if (typeof callback === "function" && event instanceof CustomEvent) {
          callback(event.detail);
        }
      };
      node.addEventListener(type, listener);
      return [type, listener] as const;
    });
    return () => {
      for (const [type, listener] of listeners) {
        node.removeEventListener(type, listener);
      }
    };
  });

  // Defines <yield-widget> after the effects above set its properties and
  // listeners (effects run in order). A server-rendered tag upgrades when the
  // element is defined and checks its configuration then, so defining it on
  // import would check the bare tag before hydration set anything.
  $effect(() => {
    if (element !== undefined) defineYieldWidget();
  });

  /** Switches the connected wallet to `chainId`, one of `onChainState`'s `chainIds`. */
  export function switchChain(chainId: number): void {
    element?.switchChain(chainId);
  }

  /** Opens the widget's help dialog. */
  export function openHelp(type: YieldWidgetHelpType): void {
    element?.openHelp(type);
  }
</script>

<yield-widget bind:this={element} {...attributes}>
  {#if chainPicker}
    <div slot="chain-picker" style="display: contents">
      {@render chainPicker()}
    </div>
  {/if}
  {#if footer}
    <div slot="footer" style="display: contents">{@render footer()}</div>
  {/if}
</yield-widget>
