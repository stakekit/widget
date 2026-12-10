/**
 * `@stakekit/widget-vue`: `<YieldWidget>`, a Vue 3 component that renders
 * the `<yield-widget>` custom element. Its props are the Host Configuration
 * (`yieldWidgetProperties`), its events the `yield-*` events under their
 * wrapper names (`yieldWidgetEvents`), emitted with the event's `detail`.
 * The first `<YieldWidget>` to mount defines the element, once it has set
 * its properties; a server renders the bare tag.
 */
import {
  defineYieldWidget,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventDetails,
  type YieldWidgetHelpType,
  type YieldWidgetProperty,
  yieldWidgetEvents,
  yieldWidgetProperties,
} from "@stakekit/widget";
import {
  camelize,
  defineComponent,
  h,
  type PropType,
  type SlotsType,
  shallowRef,
  toHandlerKey,
  type VNode,
} from "vue";

type Configuration = YieldWidgetConfiguration;

/** The Host Configuration fields typed `boolean`. */
type BooleanProperty = {
  [Key in YieldWidgetProperty]-?: [
    Exclude<Configuration[Key], undefined>,
  ] extends [boolean]
    ? Key
    : never;
}[YieldWidgetProperty];

/**
 * Declared as Vue `Boolean` props, so a bare attribute (`<YieldWidget
 * hide-gas-fee />`) is `true` and an absent one stays unset. A `Record`, so a
 * boolean field added to the configuration fails to compile until it is
 * listed here.
 */
const booleanProperties: Readonly<Record<BooleanProperty, true>> = {
  borrowEnabled: true,
  disableAutoScrollToTop: true,
  disableInitLayoutAnimation: true,
  disableInjectedProviderDiscovery: true,
  disableResizingInputFontSize: true,
  hideAccountAndChainSelector: true,
  hideChainSelector: true,
  hideGasFee: true,
  hideNetworkLogo: true,
  institutionalWallets: true,
  isSafe: true,
};

/** One prop per Host Configuration field, required where the field is. */
type YieldWidgetPropOptions = {
  [Key in YieldWidgetProperty]-?: Partial<
    Pick<Configuration, Key>
  > extends Pick<Configuration, Key>
    ? { type: PropType<Exclude<Configuration[Key], undefined>> }
    : { type: PropType<Configuration[Key]>; required: true };
};

/** One emit per `yield-*` event, under its wrapper name, with its `detail`. */
type YieldWidgetEmitOptions = {
  [Name in keyof YieldWidgetEventDetails]: (
    detail: YieldWidgetEventDetails[Name]
  ) => true;
};

type YieldWidgetSlots = {
  /** A host chain picker, shown where the widget's own one would be. */
  "chain-picker"?: () => Array<VNode>;
  /** Host content under the widget. */
  footer?: () => Array<VNode>;
};

/** What a template ref to `<YieldWidget>` reaches. */
export type YieldWidgetExposed = {
  /** The rendered `<yield-widget>`; `null` before mount and after unmount. */
  readonly element: YieldWidgetElement | null;
  /** Switches the connected wallet to `chainId`, one of `chainState`'s `chainIds`. */
  switchChain(chainId: number): void;
  /** Opens the widget's help dialog. */
  openHelp(type: YieldWidgetHelpType): void;
};

// The prop and emit tables are built from the widget's own name lists; the
// casts give them the types those lists stand for.
const props = Object.fromEntries(
  yieldWidgetProperties.map((key) => [
    key,
    Object.hasOwn(booleanProperties, key)
      ? { type: Boolean, default: undefined }
      : { type: null, default: undefined },
  ])
) as unknown as YieldWidgetPropOptions;

const emits = Object.fromEntries(
  Object.values(yieldWidgetEvents).map((name) => [name, null])
) as unknown as YieldWidgetEmitOptions;

const slotNames = ["chain-picker", "footer"] as const;

export const YieldWidget = defineComponent({
  name: "YieldWidget",
  props,
  emits,
  slots: Object as SlotsType<YieldWidgetSlots>,
  // What a template ref reaches, typed from the setup bindings of these names.
  expose: ["element", "switchChain", "openHelp"],
  setup(props, { emit, slots }) {
    const element = shallowRef<YieldWidgetElement | null>(null);
    // What each property was last set to, so an input that stays unset or
    // unchanged never writes over the element.
    const applied = new Map<YieldWidgetProperty, unknown>();
    const emitDetail = emit as (name: string, detail: unknown) => void;

    // `onYieldChainState` listens to `yield-chain-state`.
    const listeners = Object.fromEntries(
      Object.entries(yieldWidgetEvents).map(([type, name]) => [
        toHandlerKey(camelize(type)),
        (event: Event) => {
          emitDetail(name, event instanceof CustomEvent ? event.detail : null);
        },
      ])
    );

    const apply = (
      target: Element,
      values: ReadonlyMap<YieldWidgetProperty, unknown>
    ) => {
      for (const [key, value] of values) {
        if (Object.is(applied.get(key), value)) continue;
        if (value === undefined) applied.delete(key);
        else applied.set(key, value);
        Reflect.set(target, key, value);
      }
    };

    const renderWidget = () => {
      // Read during render, so a changed prop renders again.
      const values = new Map(
        yieldWidgetProperties.map((key) => [key, props[key]] as const)
      );
      // Set before the element is inserted, so it mounts with them.
      const applyValues = (vnode: VNode) => {
        if (vnode.el instanceof Element) apply(vnode.el, values);
      };
      // Defined only once its properties are set: a server-rendered tag
      // upgrades when the element is defined and checks its configuration
      // then, so defining it on import would check the bare tag before
      // hydration set anything.
      const mountWidget = (vnode: VNode) => {
        applyValues(vnode);
        defineYieldWidget();
      };
      return h(
        "yield-widget",
        {
          ref: element,
          ...listeners,
          onVnodeBeforeMount: mountWidget,
          onVnodeBeforeUpdate: applyValues,
        },
        slotNames.flatMap((name) => {
          const content = slots[name]?.();
          return content
            ? [h("div", { slot: name, style: "display: contents" }, content)]
            : [];
        })
      );
    };

    const switchChain: YieldWidgetExposed["switchChain"] = (chainId) => {
      element.value?.switchChain(chainId);
    };
    const openHelp: YieldWidgetExposed["openHelp"] = (type) => {
      element.value?.openHelp(type);
    };
    return { element, switchChain, openHelp, renderWidget };
  },
  render() {
    return this.renderWidget();
  },
});
