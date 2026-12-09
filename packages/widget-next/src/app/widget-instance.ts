import { Effect, Layer, Schema, Stream } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { GeoBlockService } from "#legacy/services/geoblocking.ts";
import type { InitParams } from "#legacy/services/wallet/init-params.ts";

import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
  WidgetInstanceShareSchema,
} from "../features/widget-instance/index.ts";
import { CompactLayout, DashboardLayout } from "../layouts/layouts.ts";
import { initialRoutePath } from "../layouts/routes.ts";
import {
  isUnderMaintenance,
  WidgetHealth,
} from "../queries/widget-health/widget-health.ts";
import {
  type WidgetConfig,
  WidgetConfigService,
} from "../services/config/widget-config.ts";
import {
  type Translator,
  WidgetTranslation,
} from "../services/translation/widget-translation.ts";
import { instanceLayer, walletLayer } from "./instance-layer.ts";
import { ShellNotice } from "./shell-notice.ts";

/** What the element hands a new Widget Instance (spec §4, §7). */
export type InstanceSeed = Readonly<{
  /** The instance's Widget Configuration service, which the element updates. */
  service: WidgetConfigService["Service"];
  /** The configuration it mounted with. */
  configuration: WidgetConfig;
  initParams: InitParams;
}>;

export const InstanceSeedSchema = Schema.declare(
  (value: unknown): value is InstanceSeed =>
    typeof value === "object" &&
    value !== null &&
    "service" in value &&
    "configuration" in value &&
    "initParams" in value
);

/** Something the widget cannot recover from: the root shows the notice. */
export const InstanceEvents = UiSchema.TaggedEnum({
  Failed: { message: Schema.String },
  /** The Layout's frame is open: the mount animation is done. */
  MountAnimationComplete: {},
});

export const WalletScopeMessage = UiSchema.TaggedEnum({
  FailedWallets: {},
  RevealedLayout: {},
});

const walletFailure = "The wallets could not start";

/**
 * Builds the wallets and the Transaction Workflow for the pages below it and
 * shows the Layout. The wallets failing to start is a widget failure, as
 * today: the widget-unavailable notice in place of the Layout.
 */
export const WalletScopeNoDeps = Html.component({
  name: "WalletScope",
  props: Schema.Struct({
    layout: Schema.Literals(["Compact", "Dashboard"]),
    initialPath: Schema.String,
  }),
  model: Schema.Struct({ failed: Schema.Boolean }),
  message: WalletScopeMessage,
  events: InstanceEvents,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({ failed: false }),
  update: {
    FailedWallets: ($) =>
      $.set({ failed: true }).emit(
        InstanceEvents.Failed({ message: walletFailure })
      ),
    RevealedLayout: ($) => $.emit(InstanceEvents.MountAnimationComplete()),
  },
  view: (h, { failed }) => {
    const { configuration, translator } = h.reads.instance;
    const { t } = translator;
    if (failed) {
      return ShellNotice(h, {
        translator,
        layout: h.props.layout,
        testId: "widget-unavailable",
        failure: true,
        icon: "WarningIcon",
        title: t("help_modals.widget_unavailable.title"),
        description: t("help_modals.widget_unavailable.description"),
      });
    }
    const layout = {
      props: {
        initialPath: h.props.initialPath,
        // The frame's opening is the mount animation; the Earn page's own
        // step joins it with the shell (15).
        revealOnMount: !(
          configuration.mountAnimationStartsFinished ||
          configuration.disableInitLayoutAnimation
        ),
        poweredByLabel: t("shared.powered_by_label"),
        brandName: t("shared.stake_kit"),
      },
      onEmit: {
        MountAnimationComplete: () => WalletScopeMessage.RevealedLayout(),
      },
    };
    return h.props.layout === "Dashboard"
      ? DashboardLayout(h, { key: "Dashboard", ...layout })
      : CompactLayout(h, { key: "Compact", ...layout });
  },
});

export const WalletScope = Component.provide(WalletScopeNoDeps, walletLayer, {
  onFailure: () => WalletScopeMessage.FailedWallets(),
});

const TranslatorSchema = Schema.declare(
  (value: unknown): value is Translator =>
    typeof value === "object" && value !== null && "t" in value
);

const InstanceProps = Schema.Struct({
  seed: InstanceSeedSchema,
  /** The copy until the instance's translation service has started. */
  translator: TranslatorSchema,
});

const WidgetInstanceStateMessage = UiSchema.TaggedEnum({
  ChangedConfiguration: {
    configuration: Schema.declare(
      (value: unknown): value is WidgetConfig =>
        typeof value === "object" && value !== null
    ),
  },
  ChangedTranslator: { translator: TranslatorSchema },
  ChangedGeoBlock: {
    geoBlock: Schema.declare(
      (value: unknown): value is WidgetInstanceShare["geoBlock"] =>
        value === false || (typeof value === "object" && value !== null)
    ),
  },
});

/**
 * The service-owned state of a Widget Instance (spec §4), hosted by it: one
 * subscription each to the Widget Configuration, translation and
 * geo-blocking, shared with every component below (`WidgetInstanceKey`).
 */
export const WidgetInstanceState = Component.define({
  name: "WidgetInstance",
  props: InstanceProps,
  model: WidgetInstanceShareSchema,
  message: WidgetInstanceStateMessage,
  shares: {
    key: WidgetInstanceKey,
    value: ({ model }) => model,
    schema: WidgetInstanceShareSchema,
  },
}).make({
  init: ($) => ({
    configuration: $.props.seed.configuration,
    initParams: $.props.seed.initParams,
    translator: $.props.translator,
    geoBlock: false,
  }),
  update: {
    ChangedConfiguration: ($, { configuration }) => $.evolve({ configuration }),
    ChangedTranslator: ($, { translator }) => $.evolve({ translator }),
    ChangedGeoBlock: ($, { geoBlock }) => $.evolve({ geoBlock }),
  },
  subscriptions: () => [
    Subscription.make(
      "configuration",
      Stream.unwrap(
        WidgetConfigService.useSync((config) => config.values)
      ).pipe(
        Stream.map((configuration) =>
          WidgetInstanceStateMessage.ChangedConfiguration({ configuration })
        )
      )
    ),
    Subscription.make(
      "translation",
      Stream.unwrap(
        WidgetTranslation.useSync((translation) => translation.translators)
      ).pipe(
        Stream.map((translator) =>
          WidgetInstanceStateMessage.ChangedTranslator({ translator })
        )
      )
    ),
    Subscription.make(
      "geo-block",
      Stream.unwrap(
        GeoBlockService.useSync((geoBlock) => geoBlock.states)
      ).pipe(
        Stream.map((geoBlock) =>
          WidgetInstanceStateMessage.ChangedGeoBlock({ geoBlock })
        )
      )
    ),
  ],
});

export const WidgetInstanceMessage = UiSchema.TaggedEnum({
  PressedCheckHealth: {},
  FailedWallets: { message: Schema.String },
  RevealedLayout: {},
});

/** Checks the API's health again now, from the maintenance notice. */
export class CheckHealth extends Command.Service<CheckHealth>()(
  "@stakekit/widget-next/app/CheckHealth",
  { invalidates: () => [WidgetHealth] }
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

/**
 * One Widget Instance (spec §4, §7): it hosts the shared instance state,
 * polls the API's health, and shows the under-maintenance screen in place
 * of the Layout while the API is down.
 */
export const WidgetInstanceNoDeps = Html.component({
  name: "WidgetInstanceRoot",
  props: InstanceProps,
  model: Schema.Null,
  message: WidgetInstanceMessage,
  events: InstanceEvents,
  reads: { instance: WidgetInstanceKey },
  queries: { health: { query: WidgetHealth, args: () => ({}) } },
}).make({
  init: () => null,
  update: {
    PressedCheckHealth: ($) => $.run(CheckHealth.make().pipe(Command.asNoop)),
    FailedWallets: ($, { message }) =>
      $.emit(InstanceEvents.Failed({ message })),
    RevealedLayout: ($) => $.emit(InstanceEvents.MountAnimationComplete()),
  },
  view: (h) => {
    const { configuration, initParams, translator } = h.reads.instance;
    const { t } = translator;
    return isUnderMaintenance(h.queries.health)
      ? ShellNotice(h, {
          translator,
          layout: configuration.layout,
          testId: "under-maintenance",
          icon: "WrenchIcon",
          title: t("help_modals.under_maintenance.title"),
          description: t("help_modals.under_maintenance.description"),
          action: {
            label: t("shared.retry"),
            onPress: WidgetInstanceMessage.PressedCheckHealth(),
          },
        })
      : WalletScope(h, {
          key: "wallets",
          props: {
            layout: configuration.layout,
            initialPath: initialRoutePath({
              borrowEnabled: configuration.borrowEnabled,
              layout: configuration.layout,
              tab: initParams.tab,
            }),
          },
          onEmit: {
            Failed: ({ message }) =>
              WidgetInstanceMessage.FailedWallets({ message }),
            MountAnimationComplete: () =>
              WidgetInstanceMessage.RevealedLayout(),
          },
        });
  },
});

/** A Widget Instance with every service it provides once (spec §4). */
export const WidgetInstance = Component.provide(
  Component.provide(WidgetInstanceNoDeps, [
    {
      provider: WidgetInstanceState,
      props: (props: typeof InstanceProps.Type) => props,
    },
  ]),
  ({ seed }) =>
    Layer.mergeAll(instanceLayer, CheckHealth.layer).pipe(
      Layer.provideMerge(Layer.succeed(WidgetConfigService, seed.service))
    )
);
