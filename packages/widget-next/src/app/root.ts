import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { HostProfile } from "#legacy/services/config/host-profile.ts";
import type { WidgetLayout } from "#legacy/services/config/widget-config-model.ts";

import { HelpRequest, HelpRequestKey } from "../features/preferences/index.ts";
import type { WidgetConfig } from "../services/config/widget-config.ts";
import type { ChainState } from "../services/host-events/host-events.ts";
import {
  standaloneTranslator,
  type Translator,
} from "../services/translation/widget-translation.ts";
import {
  DisplayPreferences,
  type PresentationSettings,
  ThemeRoot,
  type ThemeSettings,
} from "../ui/composition.ts";
import { HostSlot } from "../ui/index.ts";
import { MountAnimation } from "./mount-animation.ts";
import { ShellNotice } from "./shell-notice.ts";
import {
  type InstanceSeed,
  InstanceSeedSchema,
  WidgetInstance,
} from "./widget-instance.ts";

/**
 * What the element gives the root after each flush:
 *
 * - `Ready`: the Widget Instance the element started on the first accepted
 *   Host Configuration;
 * - `Unavailable`: no Host Configuration was accepted yet;
 * - `Refused`: another `<yield-widget>` is this document's Widget Instance
 *   (ADR draft 0001).
 */
export type RootState =
  | Readonly<{
      _tag: "Ready";
      seed: InstanceSeed;
      /** The latest Widget Configuration, which the instance also reads. */
      configuration: WidgetConfig;
    }>
  | Readonly<{ _tag: "Unavailable"; language: string | undefined }>
  | Readonly<{ _tag: "Refused" }>;

const RootStateSchema = Schema.Union([
  Schema.TaggedStruct("Ready", {
    seed: InstanceSeedSchema,
    configuration: Schema.declare(
      (value: unknown): value is WidgetConfig =>
        typeof value === "object" && value !== null
    ),
  }),
  Schema.TaggedStruct("Unavailable", {
    language: Schema.UndefinedOr(Schema.String),
  }),
  Schema.TaggedStruct("Refused", {}),
]);

export const helpTypes = ["getInTouch", "whatIsStakeKit"] as const;

export type HelpType = (typeof helpTypes)[number];

export const RootMessage = UiSchema.TaggedEnum({
  /** The host's `switchChain`, checked against the chain state first. */
  SwitchedChain: { chainId: Schema.Number },
  /** The host's `openHelp`: the shell's global modals open the help dialog. */
  RequestedHelp: { type: Schema.Literals(helpTypes) },
  /** The Widget Instance failed; it shows the widget-unavailable notice. */
  FailedInstance: { message: Schema.String },
  /** The mount animation is done (spec §7): its owner tells it once. */
  MountAnimationComplete: {},
});

export const RootEvents = UiSchema.TaggedEnum({
  ChangedChainState: {
    selectedChainId: Schema.Number,
    chainIds: Schema.Array(Schema.Number),
  },
  /** The element dispatches it as `yield-error`. */
  Failed: { message: Schema.String },
  /** The element dispatches it as `yield-mount-animation-complete`. */
  CompletedMountAnimation: {},
});

const TranslatorSchema = Schema.declare(
  (value: unknown): value is Translator =>
    typeof value === "object" && value !== null && "t" in value
);

const RootModel = Schema.Struct({
  selectedChainId: Schema.NullOr(Schema.Number),
  /** The host's latest `openHelp`, shared with the shell's global modals. */
  help: HelpRequest,
  /** The copy of the notices shown without a Widget Instance. */
  translator: TranslatorSchema,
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
  model: Pick<RootModel, "selectedChainId">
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

/**
 * The widget-unavailable notice: the initial Host Configuration was
 * rejected, or the Widget Instance failed.
 */
export const unavailableNotice = <M>(
  h: Html.H<M>,
  translator: Translator,
  layout?: WidgetLayout
) =>
  ShellNotice(h, {
    translator,
    layout,
    testId: "widget-unavailable",
    failure: true,
    icon: "WarningIcon",
    title: translator.t("help_modals.widget_unavailable.title"),
    description: translator.t("help_modals.widget_unavailable.description"),
  });

/**
 * Each Layout's Presentation Settings, before the Host Profile's overrides.
 * The Design System names the settings after the difference, never the Layout.
 */
const layoutPresentation: Readonly<Record<WidgetLayout, PresentationSettings>> =
  {
    Compact: {
      callToActionSize: "lg",
      gutter: "md",
      surfaceStyle: "filled",
      tabsIndicator: "underline",
    },
    Dashboard: {
      callToActionSize: "md",
      gutter: "lg",
      surfaceStyle: "filled",
      tabsIndicator: "pill",
    },
  };

/** A Layout's Presentation Settings under the Host Profile's overrides. */
const presentationSettings = (
  layout: WidgetLayout,
  hostProfile: Pick<HostProfile, "presentation">
): PresentationSettings => ({
  ...layoutPresentation[layout],
  ...hostProfile.presentation,
});

/** The look of a notice shown without a Widget Configuration. */
const defaultPresentation: PresentationSettings = presentationSettings(
  "Compact",
  { presentation: {} }
);

/**
 * The theme for the root's state (spec §6): the Widget Configuration's
 * Appearance, Host Profile and Layout once one is accepted, the light default
 * before. A `system` color scheme follows the operating system's.
 */
const themeSettingsOf = (
  state: RootState,
  systemColorScheme: ThemeSettings["colorScheme"]
): ThemeSettings => {
  if (state._tag !== "Ready") {
    return {
      appearance: {},
      appearancePreset: "default",
      colorScheme: "light",
      presentation: defaultPresentation,
    };
  }
  const { appearance, hostProfile, layout } = state.configuration;
  return {
    appearance,
    appearancePreset: hostProfile.appearancePreset,
    colorScheme:
      appearance.colorScheme === "system"
        ? systemColorScheme
        : appearance.colorScheme,
    presentation: presentationSettings(layout, hostProfile),
  };
};

/**
 * Shares the host's latest `openHelp` with the shell's global modals, which
 * open the help dialog (spec §2).
 */
const HelpRequestProvider = Html.component({
  name: "HelpRequest",
  props: Schema.Struct({ help: HelpRequest }),
  model: Schema.Null,
  message: Schema.Never,
  shares: {
    key: HelpRequestKey,
    schema: HelpRequest,
    value: ({ props }) => props.help,
  },
}).make({ init: () => null, update: ($) => $.model });

/**
 * The root the element mounts (spec §4): the theme root with the Widget
 * Instance, whose Layout draws the frame, or a notice in its own frame when
 * there is none, and the `footer` slot below. It owns the state the host's
 * methods change and the mount animation's end, which it reports once; a
 * failure of the Widget Instance becomes the widget-unavailable notice and
 * `yield-error`.
 * It hosts the operating system's display preferences.
 */
const RootNoDeps = Html.component({
  name: "YieldWidget",
  props: Schema.Struct({ state: RootStateSchema }),
  model: RootModel,
  message: RootMessage,
  events: RootEvents,
  reads: { display: DisplayPreferences },
}).make({
  init: () => ({
    selectedChainId: null,
    help: null,
    translator: standaloneTranslator(),
  }),
  update: {
    SwitchedChain: ($, { chainId }) => {
      const chainState = chainStateOf($.props.state, {
        selectedChainId: chainId,
      });
      return chainState?.selectedChainId === chainId
        ? $.evolve({ selectedChainId: chainId }).emit(
            RootEvents.ChangedChainState(chainState)
          )
        : $.model;
    },
    RequestedHelp: ($, { type }) =>
      $.evolve({
        help: { topic: type, request: ($.model.help?.request ?? 0) + 1 },
      }),
    FailedInstance: ($, { message }) => $.emit(RootEvents.Failed({ message })),
    MountAnimationComplete: ($) => $.emit(RootEvents.CompletedMountAnimation()),
  },
  view: (h, { translator, help }) => {
    const { state } = h.props;
    const content = () => {
      switch (state._tag) {
        case "Ready": {
          const mounted = state.seed.configuration;
          // The mount animation's owner, above the Layout (spec §4).
          return MountAnimation(h, {
            key: "mount-animation",
            props: {
              disableInitLayoutAnimation: mounted.disableInitLayoutAnimation,
              mountAnimationStartsFinished:
                mounted.mountAnimationStartsFinished,
            },
            onEmit: { Completed: () => RootMessage.MountAnimationComplete() },
            view: () =>
              HelpRequestProvider(h, {
                key: "help-request",
                props: { help },
                view: () =>
                  WidgetInstance(h, {
                    key: "instance",
                    props: { seed: state.seed, translator },
                    onEmit: {
                      Failed: ({ message }) =>
                        RootMessage.FailedInstance({ message }),
                    },
                    onFailure: () =>
                      RootMessage.FailedInstance({
                        message: "The widget failed unexpectedly",
                      }),
                    fallback: () =>
                      unavailableNotice(
                        h,
                        translator,
                        state.configuration.layout
                      ),
                  }),
              }),
          });
        }
        case "Unavailable":
          return unavailableNotice(h, translator);
        case "Refused":
          return ShellNotice(h, {
            translator,
            testId: "widget-refused",
            failure: true,
            icon: "WarningIcon",
            title: translator.tNext("widget_refused.title"),
            description: translator.tNext("widget_refused.description"),
          });
      }
    };
    const ready = state._tag === "Ready" ? state.configuration : undefined;
    return ThemeRoot(h, {
      ...themeSettingsOf(state, h.reads.display.colorScheme),
      language: state._tag === "Unavailable" ? state.language : ready?.language,
    }).children(content(), HostSlot(h, { name: "footer" }));
  },
});

export const Root = Component.provide(RootNoDeps, [DisplayPreferences]);
