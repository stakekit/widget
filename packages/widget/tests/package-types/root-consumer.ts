/**
 * A host's TypeScript against the packed package: compiled by
 * `check:package-types` in an isolated project, never in this package.
 */
import "@stakekit/widget/define";
import {
  defineYieldWidget,
  EvmChainIds,
  type SKBorrowExternalProviders,
  type SKExternalProviders,
  type SKTrackEvent,
  type SKTransactionResult,
  type SupportedSKChainIds,
  YieldCategory,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
  type YieldWidgetEventMap,
  type YieldWidgetUpdate,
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
  if (event.detail.event === "Back clicked") {
    // @ts-expect-error This action sends no properties.
    console.log(event.detail.properties.address);
  }
  if (event.detail.event === "Connected wallet") {
    const address: string = event.detail.properties.address;
    console.log(address);
    // @ts-expect-error A connection has no help topic.
    console.log(event.detail.properties.modal);
  }
  if (event.detail.event === "Help modal opened") {
    console.log(event.detail.properties.modal.toUpperCase());
  }
});
element.addEventListener("yield-page-view", ({ detail }) => {
  if (detail.page === "Earn") {
    // @ts-expect-error The Earn page sends no properties.
    console.log(detail.properties.yield);
  }
  if (detail.page === "Position details") {
    const name: string | undefined = detail.properties.yield;
    console.log(name);
    // @ts-expect-error A page view has no transaction ID.
    console.log(detail.properties.txId);
  }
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
// The host wallet's chains are any chain IDs, as its own SDK reports them.
declare const chainId: number;
element.externalProviders = {
  ...wallet,
  currentChain: chainId,
  supportedChainIds: [EvmChainIds.Ethereum, chainId],
};

declare const borrowWallet: SKBorrowExternalProviders;
const dashboard = {
  apiKey: "key",
  layout: "dashboard",
  borrowEnabled: true,
} as const;
const configure = (config: YieldWidgetConfiguration) => {
  element.config = config;
};
configure(dashboard);
configure({ ...dashboard, externalProviders: borrowWallet });
configure({ apiKey: "key", externalProviders: wallet });
configure({ apiKey: "key", variant: "finery" });
// @ts-expect-error Borrow defaults to an invalid compact layout without an explicit dashboard.
configure({ apiKey: "key", borrowEnabled: true });
// @ts-expect-error Borrow requires the dashboard.
configure({ ...dashboard, layout: "compact" });
// @ts-expect-error Borrow cannot run with flat grouping.
configure({ ...dashboard, yieldGrouping: "flat" });
// @ts-expect-error A staking-only provider cannot sign Borrow authorizations.
configure({ ...dashboard, externalProviders: wallet });
// @ts-expect-error Institutional wallets and a host wallet cannot own the same connection.
configure({
  apiKey: "key",
  institutionalWallets: true,
  externalProviders: wallet,
});
// @ts-expect-error Finery forces institutional wallets, even with an explicit false.
configure({
  apiKey: "key",
  variant: "finery",
  institutionalWallets: false,
  externalProviders: wallet,
});

// @ts-expect-error A complete configuration needs an API key.
element.config = { layout: "compact" };
const patch = {
  language: "fr",
  appearance: undefined,
} satisfies YieldWidgetUpdate;
element.update(patch);
element.update({ externalProviders: wallet });
const mixed = { ...patch, apiKey: "other" };
// @ts-expect-error Credentials are fixed, even when mixed with a live field in a variable.
element.update(mixed);
// @ts-expect-error Borrow enablement is read at mount.
element.update({ borrowEnabled: false });
// @ts-expect-error Wallet topology is not a live option.
element.update({ walletPolicy: {} });
// @ts-expect-error Provider presence is fixed.
element.update({ externalProviders: undefined });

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
