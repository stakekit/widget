import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { hostLayout } from "#legacy/services/config/widget-config-boundary.ts";

import type { WidgetConfiguration } from "../services/config/host-configuration.ts";
import type { ChainState } from "../services/host-events/host-events.ts";
import {
  HostSlot,
  WidgetFrame,
  WidgetNotice,
  WidgetRoot,
} from "../ui/index.ts";

/**
 * What the element gives the root after each flush:
 *
 * - `Ready`: the checked Widget Configuration;
 * - `Unavailable`: no Host Configuration was accepted yet;
 * - `Refused`: another `<yield-widget>` is this document's Widget Instance
 *   (ADR draft 0001).
 */
export type RootState =
  | Readonly<{ _tag: "Ready"; configuration: WidgetConfiguration }>
  | Readonly<{ _tag: "Unavailable"; language: string | undefined }>
  | Readonly<{ _tag: "Refused" }>;

const rootStateTags: ReadonlyArray<unknown> = [
  "Ready",
  "Unavailable",
  "Refused",
];

const RootStateSchema = Schema.declare(
  (input: unknown): input is RootState =>
    typeof input === "object" &&
    input !== null &&
    "_tag" in input &&
    rootStateTags.includes(input._tag)
);

export const helpTypes = ["getInTouch", "whatIsStakeKit"] as const;

export type HelpType = (typeof helpTypes)[number];

export const RootMessage = UiSchema.TaggedEnum({
  /** The host's `switchChain`, checked against the chain state first. */
  SwitchedChain: { chainId: Schema.Number },
  /** The host's `openHelp`; the help dialog arrives with the shell (15). */
  RequestedHelp: { type: Schema.Literals(helpTypes) },
});

export const RootEvents = UiSchema.TaggedEnum({
  ChangedChainState: {
    selectedChainId: Schema.Number,
    chainIds: Schema.Array(Schema.Number),
  },
});

const RootModel = Schema.Struct({
  selectedChainId: Schema.NullOr(Schema.Number),
  help: Schema.NullOr(Schema.Literals(helpTypes)),
});

export type RootModel = typeof RootModel.Type;

/**
 * The chain state the host's `chain-picker` reads (`yield-chain-state`).
 *
 * Placeholder until the wallet Feature (14) reports the connected wallet's
 * chain: an `externalProviders` wallet is on its `currentChain` and can switch
 * to its `supportedChainIds`; `switchChain` selects one of those.
 */
export const chainStateOf = (
  state: RootState,
  model: RootModel
): ChainState | undefined => {
  if (state._tag !== "Ready") return undefined;
  const wallet = state.configuration.externalProviders;
  if (wallet?.currentChain === undefined) return undefined;
  const chainIds: ReadonlyArray<number> = wallet.supportedChainIds ?? [
    wallet.currentChain,
  ];
  const selectedChainId =
    model.selectedChainId !== null && chainIds.includes(model.selectedChainId)
      ? model.selectedChainId
      : wallet.currentChain;
  return { selectedChainId, chainIds };
};

const unavailableCopy = {
  title: "Something went wrong",
  description:
    "The widget couldn't load. Please refresh the page or try again later.",
};

const refusedCopy = {
  title: "Only one widget per page",
  description: "This page already shows a Yield widget.",
};

/**
 * The root the element mounts: a placeholder frame until root composition
 * (05) provides the Widget Instance's Layers and the Layouts. It owns the
 * state the host's methods change. Copy is English until the translation
 * service arrives (05).
 */
export const Root = Html.component({
  name: "YieldWidget",
  props: Schema.Struct({ state: RootStateSchema }),
  model: RootModel,
  message: RootMessage,
  events: RootEvents,
}).make({
  init: () => ({ selectedChainId: null, help: null }),
  update: {
    SwitchedChain: ($, { chainId }) => {
      const model = { ...$.model, selectedChainId: chainId };
      const chainState = chainStateOf($.props.state, model);
      return chainState?.selectedChainId === chainId
        ? $.evolve({ selectedChainId: chainId }).emit(
            RootEvents.ChangedChainState(chainState)
          )
        : $.model;
    },
    RequestedHelp: ($, { type }) => $.evolve({ help: type }),
  },
  view: (h) => {
    const { state } = h.props;
    const ready = state._tag === "Ready" ? state.configuration : undefined;
    const language =
      state._tag === "Unavailable" ? state.language : ready?.language;
    const content = () => {
      switch (state._tag) {
        case "Ready":
          return HostSlot(h, { name: "chain-picker" });
        case "Unavailable":
          return WidgetNotice(h, {
            testId: "widget-unavailable",
            ...unavailableCopy,
          });
        case "Refused":
          return WidgetNotice(h, { testId: "widget-refused", ...refusedCopy });
      }
    };
    return WidgetRoot(h, { language }).children(
      WidgetFrame(h, { layout: ready && hostLayout(ready) }).children(
        content()
      ),
      HostSlot(h, { name: "footer" })
    );
  },
});
