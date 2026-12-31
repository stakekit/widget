/**
 * A React 19 host's TSX against the packed package, with the opt-in JSX
 * declaration: compiled by `check:package-types` in an isolated project with
 * React's types, never in this package. Each `@ts-expect-error` is a mistake
 * a host must not be able to compile.
 */
import "@stakekit/widget/define";
import {
  EvmChainIds,
  type SKExternalProviders,
  type SKTrackEvent,
  type YieldWidgetConfiguration,
  type YieldWidgetElement,
} from "@stakekit/widget";
import type {} from "@stakekit/widget/react";
import { type ComponentProps, type Ref, useMemo, useRef } from "react";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <
    Value,
  >() => Value extends Right ? 1 : 2
    ? true
    : false;
type Assert<Value extends true> = Value;

type Props = ComponentProps<"yield-widget">;

export type ReactTypeAssertions = [
  Assert<Equal<Props["ref"], Ref<YieldWidgetElement> | undefined>>,
  Assert<
    Equal<
      Parameters<NonNullable<Props["onyield-chain-state"]>>[0]["detail"],
      {
        readonly selectedChainId: number;
        readonly chainIds: ReadonlyArray<number>;
      }
    >
  >,
];

declare const wallet: SKExternalProviders;
declare const config: YieldWidgetConfiguration;

/** The Host Configuration as one prop per field, with a ref and events. */
export const FlatFields = () => {
  const widget = useRef<YieldWidgetElement>(null);
  return (
    <yield-widget
      ref={widget}
      apiKey="key"
      layout="dashboard"
      initialChain={EvmChainIds.Ethereum}
      externalProviders={wallet}
      hideGasFee
      appearance={{ colorScheme: "dark" }}
      onyield-chain-state={(event) =>
        widget.current?.switchChain(event.detail.selectedChainId)
      }
      onyield-config-error={(event) =>
        console.log(event.detail.issues.map((issue) => issue.path))
      }
      onyield-mount-animation-complete={() =>
        widget.current?.update({ layout: "compact" })
      }
    >
      <button slot="footer" type="button">
        Help
      </button>
    </yield-widget>
  );
};

/** The Host Configuration whole, memoized so each render keeps it. */
export const WholeConfig = () => {
  const memoized = useMemo(
    (): YieldWidgetConfiguration => ({
      apiKey: "key",
      layout: "dashboard",
      borrowEnabled: true,
    }),
    []
  );
  return (
    <yield-widget
      config={memoized}
      onyield-track={(event) => {
        const name: SKTrackEvent = event.detail.event;
        console.log(name);
      }}
    />
  );
};

export const Mistakes = () => {
  const div = useRef<HTMLDivElement>(null);
  const widget = useRef<YieldWidgetElement>(null);
  // @ts-expect-error Read at mount: `update` cannot change the API key.
  widget.current?.update({ apiKey: "other" });
  // @ts-expect-error Not a help type.
  widget.current?.openHelp("faq");
  return [
    // @ts-expect-error `config` and per-field props are exclusive.
    <yield-widget config={config} apiKey="key" />,
    // @ts-expect-error Even optional fields must be inside `config`.
    <yield-widget config={config} hideGasFee />,
    // @ts-expect-error A whole configuration must meet the same Borrow rules.
    <yield-widget config={{ apiKey: "key", borrowEnabled: true }} />,
    // @ts-expect-error The API key is required.
    <yield-widget layout="compact" />,
    // @ts-expect-error The API key is required in `config` too.
    <yield-widget config={{ layout: "compact" }} />,
    // @ts-expect-error `config` is an object property, not attribute text.
    <yield-widget config="{}" />,
    // @ts-expect-error The API key is a string.
    <yield-widget apiKey={1} />,
    // @ts-expect-error Not a Layout.
    <yield-widget apiKey="key" layout="wide" />,
    // @ts-expect-error Borrow needs the dashboard Layout.
    <yield-widget apiKey="key" borrowEnabled />,
    // @ts-expect-error The ref is the widget element's.
    <yield-widget ref={div} apiKey="key" />,
    // @ts-expect-error The event carries the track detail, not a string.
    <yield-widget apiKey="k" onyield-track={(e: CustomEvent<string>) => e} />,
    // @ts-expect-error The chain state has no `chain`.
    <yield-widget apiKey="k" onyield-chain-state={(e) => e.detail.chain} />,
  ];
};
