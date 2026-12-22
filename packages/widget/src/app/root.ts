import { Predicate, Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { ChainState } from "../domain/host-events/contract.ts";
import {
  ClosedHelpRequest,
  HelpRequest,
  HelpRequestKey,
} from "../features/preferences/index.ts";
import { helpModal, helpTitles } from "../features/preferences/views.ts";
import type { HostPresentation } from "../services/config/host-configuration.ts";
import type { HostProfile } from "../services/config/host-profile.ts";
import type { WidgetLayout } from "../services/config/widget-config-model.ts";
import type { WidgetConfig } from "../services/config/widget-config-model.ts";
import {
  standaloneTranslator,
  type Translator,
} from "../services/translation/widget-translation.ts";
import { opaque } from "../shared/effect/held-schema.ts";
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
 * - `Unavailable`: no Host Configuration was accepted yet; its notice looks
 *   as the rejected one asks;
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
  | Readonly<{ _tag: "Unavailable"; presentation: HostPresentation }>
  | Readonly<{ _tag: "Refused" }>;

const HostPresentationSchema = opaque(
  "HostPresentation",
  (value: unknown): value is HostPresentation =>
    Predicate.isObjectOrArray(value) &&
    "appearance" in value &&
    "hostProfile" in value &&
    "layout" in value
);

const RootStateSchema = Schema.Union([
  Schema.TaggedStruct("Ready", {
    seed: InstanceSeedSchema,
    configuration: WidgetConfigSchema,
  }),
  Schema.TaggedStruct("Unavailable", { presentation: HostPresentationSchema }),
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
  /** The host's `openHelp`: the help dialog opens. */
  RequestedHelp: { type: Schema.Literals(helpTypes) },
  /** The user closed the dialog of the help request numbered `request`. */
  ClosedHelp: { request: Schema.Number },
  /** The Widget Instance failed; it shows the widget-unavailable notice. */
  FailedInstance: { message: Schema.String },
  /** The Widget Instance itself is gone, and the root shows that notice. */
  LostInstance: {},
  /** The language the host asks for changed. */
  ChangedLanguage: {
    language: Schema.UndefinedOr(Schema.Literals(["en", "fr"])),
  },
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
  /**
   * The help dialog titled `modal` opened without a Widget Instance to track
   * it: the element dispatches it as `yield-track`.
   */
  OpenedHelp: { modal: Schema.String },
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
  /** The Widget Instance failed as a whole: a notice shows in its place. */
  instanceLost: Schema.Boolean,
  /** The Layout the Widget Instance changed to; null in the one it mounted. */
  layout: Schema.NullOr(WidgetLayoutSchema),
  /** The copy of what shows without a Widget Instance. */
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

/** A state with a host's presentation: a refused widget reads none. */
type PresentedState = Exclude<RootState, { readonly _tag: "Refused" }>;

/** The host's presentation as far as it is known. */
const presentationOf = (state: PresentedState): HostPresentation =>
  state._tag === "Ready" ? state.configuration : state.presentation;

const languageOf = (state: RootState) =>
  state._tag === "Refused" ? undefined : presentationOf(state).language;

/**
 * The Layout shown: the one the Widget Instance changed to, or mounted with,
 * which can trail the host's; without an instance, the one the host asks for.
 */
const shownLayoutOf = (
  state: PresentedState,
  model: Pick<RootModel, "layout">
): WidgetLayout =>
  model.layout ??
  (state._tag === "Ready"
    ? state.seed.configuration.layout
    : state.presentation.layout);

/**
 * The theme for the root's state (spec §6): the Appearance and Host Profile
 * the host asks for and the Layout shown, or the light default for a refused
 * widget. A `system` color scheme follows the operating system's.
 */
const themeSettingsOf = (
  state: RootState,
  model: Pick<RootModel, "layout">,
  systemColorScheme: ThemeSettings["colorScheme"]
): ThemeSettings => {
  if (state._tag === "Refused") {
    return {
      appearance: {},
      appearancePreset: "default",
      colorScheme: "light",
      presentation: presentationSettings("Compact", { presentation: {} }),
    };
  }
  const { appearance, hostProfile } = presentationOf(state);
  return {
    appearance,
    appearancePreset: hostProfile.appearancePreset,
    colorScheme:
      appearance.colorScheme === "system"
        ? systemColorScheme
        : appearance.colorScheme,
    presentation: presentationSettings(
      shownLayoutOf(state, model),
      hostProfile
    ),
  };
};

/** Whether a Widget Instance shows, whose global modals open help. */
const showsInstance = (
  state: RootState,
  model: Pick<RootModel, "instanceLost">
) => state._tag === "Ready" && !model.instanceLost;

const HelpRequestEvents = UiSchema.TaggedEnum({
  Closed: { request: Schema.Number },
});

/**
 * Shares the host's latest `openHelp` with the shell's global modals, which
 * open the help dialog (spec §2) and tell once the user closed it.
 */
const HelpRequestProvider = Html.component({
  name: "HelpRequest",
  props: Schema.Struct({ help: HelpRequest }),
  model: Schema.Null,
  message: Schema.Union([ClosedHelpRequest]),
  events: HelpRequestEvents,
  shares: {
    key: HelpRequestKey,
    schema: HelpRequest,
    value: ({ props }) => props.help,
    receives: ["ClosedHelpRequest"],
  },
}).make({
  init: () => null,
  update: ($, { request }) => $.emit(HelpRequestEvents.Closed({ request })),
});

/**
 * The root the element mounts (spec §4): the theme root with the Widget
 * Instance, whose Layout draws the frame, or a notice in its own frame when
 * there is none, over which it opens help itself; and the `footer` slot
 * below, outside the theme root, so host content keeps the page's text
 * styles. It owns the state the host's methods change and the mount
 * animation's end, which it reports once; a failure of the Widget Instance
 * becomes the widget-unavailable notice and `yield-error`. It hosts the
 * operating system's display preferences.
 */
const RootNoDeps = Html.component({
  name: "YieldWidget",
  props: Schema.Struct({ state: RootStateSchema }),
  model: RootModel,
  message: RootMessage,
  events: RootEvents,
  reads: { display: DisplayPreferences },
}).make({
  init: ($) => ({
    chainState: null,
    switchRequest: null,
    help: null,
    instanceLost: false,
    layout: null,
    translator: standaloneTranslator(languageOf($.props.state)),
  }),
  onPropsChange: ({ state }, previous) => {
    const language = languageOf(state);
    return language === languageOf(previous.state)
      ? undefined
      : RootMessage.ChangedLanguage({ language });
  },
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
    RequestedHelp: ($, { type }) => {
      const requested = $.evolve({
        help: {
          topic: type,
          request: ($.model.help?.request ?? 0) + 1,
          open: true,
        },
      });
      if (showsInstance($.props.state, $.model)) return requested;
      const { trackedTitle } = helpTitles(
        $.model.translator,
        { _tag: "Help", topic: type },
        null
      );
      return requested.emit(RootEvents.OpenedHelp({ modal: trackedTitle }));
    },
    ClosedHelp: ($, { request }) =>
      $.model.help?.request === request
        ? $.evolve({ help: { ...$.model.help, open: false } })
        : $.model,
    ChangedLayout: ($, { layout }) => $.evolve({ layout }),
    ChangedLanguage: ($, { language }) =>
      $.evolve({ translator: standaloneTranslator(language) }),
    FailedInstance: ($, { message }) => $.emit(RootEvents.Failed({ message })),
    LostInstance: ($) =>
      $.evolve({ instanceLost: true }).emit(
        RootEvents.Failed({ message: unexpectedFailure })
      ),
    MountAnimationComplete: ($) => $.emit(RootEvents.CompletedMountAnimation()),
  },
  view: (h, model) => {
    const { translator, help, switchRequest } = model;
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
                onEmit: {
                  Closed: ({ request }) => RootMessage.ClosedHelp({ request }),
                },
                view: () =>
                  WidgetInstance(h, {
                    key: "instance",
                    props: { seed: state.seed, translator, switchRequest },
                    onEmit: {
                      Failed: ({ message }) =>
                        RootMessage.FailedInstance({ message }),
                      ChangedChainState: ({ chainState }) =>
                        RootMessage.ChangedChainState({ chainState }),
                      ChangedLayout: ({ layout }) =>
                        RootMessage.ChangedLayout({ layout }),
                    },
                    onFailure: () => RootMessage.LostInstance(),
                    // Nothing while its services build: the Layout's
                    // frame opens from no height once they are ready.
                    fallback: (result) =>
                      result._tag === "Failure"
                        ? unavailableNotice(
                            h,
                            translator,
                            shownLayoutOf(state, model)
                          )
                        : Box(h),
                  }),
              }),
          });
        }
        case "Unavailable":
          return unavailableNotice(h, translator, shownLayoutOf(state, model));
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
    return Box(h).children(
      ThemeRoot(h, {
        ...themeSettingsOf(state, model, h.reads.display.colorScheme),
        language: translator.language,
      }).children(
        content(),
        help !== null &&
          !showsInstance(state, model) &&
          helpModal(h, {
            // Keyed by the request, as the global modals key theirs.
            key: `help-${help.request}`,
            translator,
            content: { _tag: "Help", topic: help.topic },
            region: null,
            open: help.open,
            onClose: RootMessage.ClosedHelp({ request: help.request }),
          })
      ),
      HostSlot(h, { name: "footer" })
    );
  },
});

export const Root = Component.provide(RootNoDeps, [DisplayPreferences]);
