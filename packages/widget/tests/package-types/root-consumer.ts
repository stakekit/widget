/**
 * A host's TypeScript against the packed package: compiled by
 * `check:package-types` in an isolated project, never in this package.
 */
import "@stakekit/widget/define";
import {
  defineYieldWidget,
  EvmChainIds,
  type SKExternalProviders,
  type SKTrackEvent,
  type SKTransactionResult,
  type SupportedSKChainIds,
  YieldCategory,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
} from "@stakekit/widget";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <
    Value,
  >() => Value extends Right ? 1 : 2
    ? true
    : false;
type Assert<Value extends true> = Value;

export type RootTypeAssertions = [
  // The tag name types the element.
  Assert<Equal<HTMLElementTagNameMap["yield-widget"], YieldWidgetElement>>,
  Assert<
    Equal<YieldWidgetElement["layout"], "compact" | "dashboard" | undefined>
  >,
  Assert<
    Equal<
      NonNullable<YieldWidgetConfiguration["initialChain"]>,
      SupportedSKChainIds
    >
  >,
  // Bare-string wallet results are gone.
  Assert<Equal<Extract<SKTransactionResult, string>, never>>,
  // Declared-but-never-sent tracking events are gone.
  Assert<Equal<Extract<SKTrackEvent, "Yield selected">, never>>,
  Assert<
    Equal<
      YieldWidgetEventMap["yield-chain-state"]["detail"],
      {
        readonly selectedChainId: number;
        readonly chainIds: ReadonlyArray<number>;
      }
    >
  >,
];

const element = document.createElement("yield-widget");
element.apiKey = "api-key";
element.layout = "dashboard";
element.addEventListener("yield-track", (event) => {
  const name: SKTrackEvent = event.detail.event;
  console.log(name, event.detail.properties);
});
element.addEventListener("yield-config-error", (event) => {
  for (const issue of event.detail.issues)
    console.log(issue.path, issue.message);
});
element.openHelp("getInTouch");
element.switchChain(EvmChainIds.Ethereum);

const wallet: SKExternalProviders = {
  type: "generic",
  currentAddress: "",
  provider: {
    signMessage: async () => ({ type: "cancelled" }),
    switchChain: async () => {},
    sendTransaction: async () => ({ type: "success", txHash: "0x1" }),
  },
};
element.externalProviders = wallet;

export const rootValues = {
  category: YieldCategory.Stake,
  definition: defineYieldWidget(),
};

/**
 * An inferred export that mentions the element, as a framework wrapper's
 * component does: its declaration must name the type through the root.
 */
export const wrapperBinding = () => ({
  element: document.createElement("yield-widget"),
});
