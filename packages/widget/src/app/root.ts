import { Schema, Stream } from "effect";
import { Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { ChainState } from "../domain/host-events/contract.ts";
import { HelpRequest, HelpRequestKey } from "../features/preferences/index.ts";
import type { HostProfile } from "../services/config/host-profile.ts";
import type { WidgetLayout } from "../services/config/widget-config-model.ts";
import type { WidgetConfig } from "../services/config/widget-config-model.ts";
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
import { Box, HostSlot } from "../ui/index.ts";
import { MountAnimation } from "./mount-animation.ts";
import { ShellNotice } from "./shell-notice.ts";
import {
  type InstanceSeed,
  InstanceSeedSchema,
  TranslatorSchema,
  unexpectedFailure,
  WidgetConfigSchema,
  WidgetInstance,
  WidgetLayoutSchema,
} from "./widget-instance.ts";

/**
 * What the element gives the root after each flush:
 *
 * - `Ready`: the Widget Instance the element started on the first accepted
 *   Host Configuration;
 * - `Unavailable`: no Host Configuration was accepted yet;
 * - `Refused`: another `<yield-widget>` is this document's Widget Instance
 *   (ADR 0001).
 */
export type RootState =
  | Readonly<{
      _tag: "Ready";
      seed: InstanceSeed;
      /**
       * The latest Widget Configuration, as the host asked for it: the
       * instance can hold its `layout` back.
       */
      configuration: WidgetConfig;
    }>
  | Readonly<{ _tag: "Unavailable"; language: string | undefined }>
  | Readonly<{ _tag: "Refused" }>;

const RootStateSchema = Schema.Union([
  Schema.TaggedStruct("Ready", {
    seed: InstanceSeedSchema,
    configuration: WidgetConfigSchema,
  }),
  Schema.TaggedStruct("Unavailable", {
    language: Schema.UndefinedOr(Schema.String),
  }),
  Schema.TaggedStruct("Refused", {}),
]);

export const helpTypes = ["getInTouch", "whatIsStakeKit"] as const;

export type HelpType = (typeof helpTypes)[number];

const ChainStateSchema = Schema.Struct({
  selectedChainId: Schema.Number,
  chainIds: Schema.Array(Schema.Number),
});

export const RootMessage = UiSchema.TaggedEnum({
  /** The host's `switchChain`, checked against the chain state first. */
  SwitchedChain: { chainId: Schema.Number },
  /** The wallet's chain state changed; null without a wallet to switch. */
  ChangedChainState: { chainState: Schema.NullOr(ChainStateSchema) },
  /** The host's `openHelp`: the shell's global modals open the help dialog. */
  RequestedHelp: { type: Schema.Literals(helpTypes) },
  /** The Widget Instance failed; it shows the widget-unavailable notice. */
  FailedInstance: { message: Schema.String },
  /** The Layout the Widget Instance shows, which can trail the host's. */
  ChangedLayout: { layout: WidgetLayoutSchema },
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

const RootModel = Schema.Struct({
  /** The wallet's chain state, which the host's `chain-picker` reads. */
  chainState: Schema.NullOr(ChainStateSchema),
  /** The host's latest `switchChain`, numbered so a repeat runs again. */
  switchRequest: Schema.NullOr(
    Schema.Struct({ id: Schema.Number, chainId: Schema.Number })
  ),
  /** The host's latest `openHelp`, shared with the shell's global modals. */
  help: HelpRequest,
  /** The Layout the Widget Instance shows; null until it reports one. */
  layout: Schema.NullOr(WidgetLayoutSchema),
  /** The copy of the notices shown without a Widget Instance. */
  translator: TranslatorSchema,
});

export type RootModel = typeof RootModel.Type;

/**
 * The chain state the host's `chain-picker` reads (`yield-chain-state`,
 * spec §2): the connected wallet's chain and the chains its connector can
 * switch to, as the wallet reports them; none without a Widget Instance or
 * a wallet that can switch.
 */
export const chainStateOf = (
  state: RootState,
  model: Pick<RootModel, "chainState">
): ChainState | undefined =>
  state._tag === "Ready" ? (model.chainState ?? undefined) : undefined;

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
 * Appearance and Host Profile and the Layout shown once one is accepted, the
 * light default before. A `system` color scheme follows the operating system's.
 */
const themeSettingsOf = (
  state: RootState,
  shownLayout: WidgetLayout | null,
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
    presentation: presentationSettings(shownLayout ?? layout, hostProfile),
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
    chainState: null,
    switchRequest: null,
    help: null,
    layout: null,
    translator: standaloneTranslator(),
  }),
  update: {
    // The wallet reports the switch through its chain state.
    SwitchedChain: ($, { chainId }) =>
      chainStateOf($.props.state, $.model)?.chainIds.includes(chainId) === true
        ? $.evolve({
            switchRequest: {
              id: ($.model.switchRequest?.id ?? 0) + 1,
              chainId,
            },
          })
        : $.model,
    ChangedChainState: ($, { chainState }) =>
      chainState === null
        ? $.evolve({ chainState })
        : $.evolve({ chainState }).emit(
            RootEvents.ChangedChainState(chainState)
          ),
    RequestedHelp: ($, { type }) =>
      $.evolve({
        help: { topic: type, request: ($.model.help?.request ?? 0) + 1 },
      }),
    ChangedLayout: ($, { layout }) => $.evolve({ layout }),
    FailedInstance: ($, { message }) => $.emit(RootEvents.Failed({ message })),
    MountAnimationComplete: ($) => $.emit(RootEvents.CompletedMountAnimation()),
  },
  subscriptions: ({ props: { state } }) => [
    state._tag === "Ready" &&
      Subscription.make(
        "layout",
        state.seed.service.values.pipe(
          Stream.map(({ layout }) => layout),
          Stream.changes,
          Stream.map((layout) => RootMessage.ChangedLayout({ layout }))
        )
      ),
  ],
  view: (h, { translator, help, layout, switchRequest }) => {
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
                    props: { seed: state.seed, translator, switchRequest },
                    onEmit: {
                      Failed: ({ message }) =>
                        RootMessage.FailedInstance({ message }),
                      ChangedChainState: ({ chainState }) =>
                        RootMessage.ChangedChainState({ chainState }),
                    },
                    onFailure: () =>
                      RootMessage.FailedInstance({
                        message: unexpectedFailure,
                      }),
                    // Nothing while its services build: the Layout's
                    // frame opens from no height once they are ready.
                    fallback: (result) =>
                      result._tag === "Failure"
                        ? unavailableNotice(
                            h,
                            translator,
                            layout ?? state.configuration.layout
                          )
                        : Box(h),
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
            title: translator.t("widget_refused.title"),
            description: translator.t("widget_refused.description"),
          });
      }
    };
    const ready = state._tag === "Ready" ? state.configuration : undefined;
    return ThemeRoot(h, {
      ...themeSettingsOf(state, layout, h.reads.display.colorScheme),
      language: state._tag === "Unavailable" ? state.language : ready?.language,
    }).children(content(), HostSlot(h, { name: "footer" }));
  },
});

export const Root = Component.provide(RootNoDeps, [DisplayPreferences]);
