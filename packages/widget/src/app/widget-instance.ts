import { Effect, Equal, Layer, Schema, Stream, Predicate } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { CheckKycStatus, KycVerifications } from "../features/kyc/pages.ts";
import { ConnectDialog, WalletState } from "../features/wallet/pages.ts";
import { WalletKey } from "../features/wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
  WidgetInstanceShareSchema,
} from "../features/widget-instance/index.ts";
import { GlobalModals } from "../features/widget-shell/pages.ts";
import { pathInLayout } from "../layouts/layout-path.ts";
import { CompactLayout, DashboardLayout } from "../layouts/layouts.ts";
import { CompactRoute, initialRoutePath } from "../layouts/routes.ts";
import { ProjectCampaigns } from "../queries/project-campaigns/project-campaigns.ts";
import {
  isUnderMaintenance,
  WidgetHealth,
} from "../queries/widget-health/widget-health.ts";
import { YieldProviders } from "../queries/yield-provider/yield-provider.ts";
import type { InitParams } from "../services/config/init-params.ts";
import type { WidgetConfig } from "../services/config/widget-config-model.ts";
import { WidgetConfigService } from "../services/config/widget-config.ts";
import { GeoBlockService, GeoBlockState } from "../services/geoblocking.ts";
import { WidgetHistory } from "../services/navigation/router.ts";
import { TransactionWorkflowService } from "../services/transaction-workflow/transaction-workflow-service.ts";
import {
  type Translator,
  WidgetTranslation,
} from "../services/translation/widget-translation.ts";
import { canTrackExternalRequests } from "../services/wallet/external-provider.ts";
import { WalletModal } from "../services/wallet/wallet-modal.ts";
import { walletScopeFromState } from "../services/wallet/wallet-scope-adapter.ts";
import { WalletService } from "../services/wallet/wallet-service.ts";
import { held, opaque } from "../shared/effect/held-schema.ts";
import { WalletModalKey } from "../ui/composition.ts";
import { Box } from "../ui/index.ts";
import { instanceLayer, walletLayer } from "./instance-layer.ts";
import { ShellNotice } from "./shell-notice.ts";
import { transactionWorkflowResourceEventProjection } from "./transaction-workflow-event-projection.ts";

/** What the element hands a new Widget Instance (spec §4, §7). */
export type InstanceSeed = Readonly<{
  /** The instance's Widget Configuration service, which the element updates. */
  service: WidgetConfigService["Service"];
  /** The configuration it mounted with. */
  configuration: WidgetConfig;
  initParams: InitParams;
}>;

export const InstanceSeedSchema = opaque(
  "InstanceSeed",
  (value: unknown): value is InstanceSeed =>
    Predicate.isObjectOrArray(value) &&
    "service" in value &&
    "configuration" in value &&
    "initParams" in value
);

/** A Widget Configuration, which holds the host's callbacks. */
export const WidgetConfigSchema = opaque(
  "WidgetConfig",
  (value: unknown): value is WidgetConfig => Predicate.isObjectOrArray(value)
);

export const TranslatorSchema = opaque(
  "Translator",
  (value: unknown): value is Translator =>
    Predicate.isObjectOrArray(value) && "t" in value
);

export const WidgetLayoutSchema = Schema.Literals(["Compact", "Dashboard"]);

const ChainStateSchema = Schema.Struct({
  selectedChainId: Schema.Number,
  chainIds: Schema.Array(Schema.Number),
});

/** A host's `switchChain`, numbered so a repeated request runs again. */
const SwitchRequestSchema = Schema.NullOr(
  Schema.Struct({ id: Schema.Number, chainId: Schema.Number })
);

const walletScopeEvents = {
  /** A failure the widget reports to the host (`yield-error`). */
  Failed: { message: Schema.String },
  /** The wallet's chain state (`yield-chain-state`); null without one. */
  ChangedChainState: { chainState: Schema.NullOr(ChainStateSchema) },
};

export const WalletScopeEvents = UiSchema.TaggedEnum({
  ...walletScopeEvents,
  /** The wallets could not start: this start is over. */
  FailedStart: {},
  /** The user asked for another start. */
  RequestedStart: {},
});

export const InstanceEvents = UiSchema.TaggedEnum({
  ...walletScopeEvents,
  /** The Layout shown changed: the root's theme follows it. */
  ChangedLayout: { layout: WidgetLayoutSchema },
});

export const WalletScopeMessage = UiSchema.TaggedEnum({
  FailedWallets: {},
  FailedLayout: {},
  PressedTryAgain: {},
  ChangedWallet: { chainState: Schema.NullOr(ChainStateSchema) },
  RequestedSwitchChain: { chainId: Schema.Number },
});

/**
 * Switches the wallet to a chain the host asked for (`switchChain`); the
 * element checked that the wallet can switch to it. A switch the wallet
 * declines changes nothing.
 */
export class SwitchChainForHost extends Command.Service<SwitchChainForHost>()(
  "@stakekit/widget/app/SwitchChainForHost",
  { args: { chainId: Schema.Number }, mode: "switch" }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) =>
        ({ chainId }) =>
          wallet.selectNetwork({ intent: "Host", chainId }).pipe(Effect.ignore)
    )
  );
}

const walletFailure = "The wallets could not start";

/** The host's `yield-error` for a defect in the widget itself. */
export const unexpectedFailure = "The widget failed unexpectedly";

/**
 * Builds the wallets and the Transaction Workflow for the pages below it,
 * owns the wallet's shared state (`WalletKey`), and shows the Layout with
 * the wallet picker beside it, or a notice in its place: while the API
 * enables no network the wallets can use, or none the host's External
 * Provider supports. It reports the wallet's chain state and runs the host's
 * `switchChain`. The wallets failing to start is a widget failure: the
 * widget-unavailable notice in place of the Layout, which offers another
 * start. So is a defect in the Layout, without that offer: the wallets
 * started, and their Wallet Topology is fixed. When the API refused the user's region, the wallet layer goes on
 * without a wallet instead, and the Layout keeps working behind the geo-block
 * notice. A `layout` the host changes while an Execution runs waits until the
 * user leaves it, on Steps or Complete. Under maintenance it draws nothing,
 * while its wallets and the Transaction Workflow, which owns pending wallet
 * requests, keep running (spec §§4–5).
 */
export const WalletScopeNoDeps = Html.component({
  name: "WalletScope",
  props: Schema.Struct({
    layout: WidgetLayoutSchema,
    initialPath: Schema.String,
    switchRequest: SwitchRequestSchema,
    /** The Widget Instance shows the maintenance notice in its place. */
    underMaintenance: Schema.Boolean,
  }),
  model: Schema.Struct({
    /** What failed: the wallets' start or the Layout. */
    failed: Schema.NullOr(Schema.Literals(["Start", "Layout"])),
    chainState: Schema.NullOr(ChainStateSchema),
  }),
  message: WalletScopeMessage,
  events: WalletScopeEvents,
  reads: {
    instance: WidgetInstanceKey,
    wallet: {
      provider: WalletKey,
      onChange: ({ choices }) =>
        WalletScopeMessage.ChangedWallet({ chainState: choices.host }),
    },
  },
}).make({
  init: () => ({ failed: null, chainState: null }),
  onPropsChange: (props, previous) =>
    props.switchRequest !== null &&
    props.switchRequest.id !== previous.switchRequest?.id
      ? WalletScopeMessage.RequestedSwitchChain({
          chainId: props.switchRequest.chainId,
        })
      : undefined,
  subscriptions: () => [
    // Another Layout would unmount the Transaction Flow with its Execution.
    Subscription.make(
      "layout-hold",
      Stream.unwrap(
        TransactionWorkflowService.useSync((workflows) => workflows.live)
      ).pipe(
        Stream.mapEffect((live) =>
          WidgetConfigService.use((config) => config.holdLayout(live))
        ),
        Stream.drain
      )
    ),
    // What a Transaction Workflow changed on-chain is read again.
    Subscription.make(
      "transaction-workflow-resources",
      transactionWorkflowResourceEventProjection.pipe(
        Stream.orDie,
        Stream.drain
      )
    ),
  ],
  update: {
    FailedWallets: ($) =>
      $.evolve({ failed: "Start" })
        .emit(WalletScopeEvents.FailedStart())
        .emit(WalletScopeEvents.Failed({ message: walletFailure })),
    // The Layout fails with the services it waits for: that is one failure.
    FailedLayout: ($) =>
      $.model.failed === null
        ? $.evolve({ failed: "Layout" }).emit(
            WalletScopeEvents.Failed({ message: unexpectedFailure })
          )
        : $.model,
    PressedTryAgain: ($) => $.emit(WalletScopeEvents.RequestedStart()),
    ChangedWallet: ($, { chainState }) =>
      Equal.equals(chainState, $.model.chainState)
        ? $.model
        : $.evolve({ chainState }).emit(
            WalletScopeEvents.ChangedChainState({ chainState })
          ),
    RequestedSwitchChain: ($, { chainId }) =>
      $.run(SwitchChainForHost.make({ chainId })),
  },
  view: (h, { failed }) => {
    const { configuration, translator } = h.reads.instance;
    const wallet = h.reads.wallet;
    const { t } = translator;
    const { layout } = h.props;
    if (h.props.underMaintenance) return Box(h).attr("hidden", "");
    if (failed !== null) {
      const startFailed = failed === "Start";
      return ShellNotice(h, {
        translator,
        layout,
        testId: "widget-unavailable",
        failure: true,
        icon: "WarningIcon",
        title: t("help_modals.widget_unavailable.title"),
        description: t(
          startFailed
            ? "help_modals.widget_unavailable.try_again_description"
            : "help_modals.widget_unavailable.description"
        ),
        action: startFailed
          ? {
              label: t("shared.retry"),
              onPress: WalletScopeMessage.PressedTryAgain(),
            }
          : undefined,
      });
    }
    if (wallet.noEnabledNetworks) {
      return ShellNotice(h, {
        translator,
        layout,
        testId: "no-enabled-yields",
        icon: "LayersIcon",
        title: t("help_modals.no_enabled_yields.title"),
        description: t("help_modals.no_enabled_yields.description"),
      });
    }
    if (!wallet.externalProviderChainsEnabled) {
      return ShellNotice(h, {
        translator,
        layout,
        testId: "network-not-supported",
        icon: "ArrowsLeftRightIcon",
        title: t("help_modals.network_not_supported.title"),
        description: t("help_modals.network_not_supported.description"),
      });
    }
    const layoutOptions = {
      props: {
        initialPath: h.props.initialPath,
        // The frame's opening is the mount animation's layout step.
        revealOnMount: !(
          configuration.mountAnimationStartsFinished ||
          configuration.disableInitLayoutAnimation
        ),
        poweredByLabel: t("shared.powered_by_label"),
        brandName: t("shared.stake_kit"),
        walletScope: walletScopeFromState(wallet.connection),
        borrowEnabled: configuration.borrowEnabled,
        tracksExternalRequests: canTrackExternalRequests(
          configuration.externalProviders
        ),
      },
      onFailure: () => WalletScopeMessage.FailedLayout(),
    };
    return Box(h).children(
      layout === "Dashboard"
        ? DashboardLayout(h, { key: "Dashboard", ...layoutOptions })
        : CompactLayout(h, { key: "Compact", ...layoutOptions }),
      // The wallet picker, which the wallet modal service opens.
      ConnectDialog(h, { key: "connect-dialog" })
    );
  },
});

export const WalletScope = Component.provide(
  WalletScopeNoDeps,
  [WalletState, Layer.provideMerge(SwitchChainForHost.layer, walletLayer)],
  { onFailure: () => WalletScopeMessage.FailedWallets() }
);

const InstanceProps = Schema.Struct({
  seed: InstanceSeedSchema,
  /** The copy until the instance's translation service has started. */
  translator: TranslatorSchema,
});

const WidgetInstanceStateMessage = UiSchema.TaggedEnum({
  ChangedConfiguration: { configuration: WidgetConfigSchema },
  ChangedTranslator: { translator: TranslatorSchema },
  ChangedGeoBlock: {
    geoBlock: held(
      "GeoBlockState",
      (value: unknown): value is WidgetInstanceShare["geoBlock"] =>
        value === false || Predicate.isObjectOrArray(value),
      GeoBlockState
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

const WalletModalStateMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
});

/**
 * Whether a wallet SDK's own modal is open (AppKit's, TonConnect's), as the
 * wallet services report it (spec §6), shared under `WalletModalKey`: every
 * open `Modal` of the Widget Instance steps aside while it is.
 */
export const WalletModalState = Component.define({
  name: "WalletModal",
  model: Schema.Boolean,
  message: WalletModalStateMessage,
  shares: {
    key: WalletModalKey,
    value: ({ model }) => model,
    schema: Schema.Boolean,
  },
}).make({
  init: () => false,
  update: (_, { open }) => open,
  subscriptions: () => [
    Subscription.make(
      "presentation",
      Stream.unwrap(
        WalletModal.useSync((modal) => modal.presentationOpen.changes)
      ).pipe(
        Stream.map((open) => WalletModalStateMessage.ChangedOpen({ open }))
      )
    ),
  ],
});

export const WidgetInstanceMessage = UiSchema.TaggedEnum({
  PressedCheckHealth: {},
  ChangedHealth: { underMaintenance: Schema.Boolean },
  Failed: { message: Schema.String },
  FailedWalletStart: {},
  RequestedWalletStart: {},
  ChangedChainState: { chainState: Schema.NullOr(ChainStateSchema) },
  ChangedLayout: { layout: WidgetLayoutSchema },
  ChangedPath: { path: Schema.String },
});

const initialPath = ({
  configuration,
  initParams,
}: Pick<InstanceSeed, "configuration" | "initParams">) =>
  initialRoutePath({
    borrowEnabled: configuration.borrowEnabled,
    layout: configuration.layout,
    tab: initParams.tab,
  });

// Both reads are independent of the wallet. The instance cache starts them
// without waiting for a result, and Earn joins any fetch still in flight.
const prefetchEarn = Subscription.make(
  "prefetch-earn",
  Stream.fromEffect(
    Effect.andThen(YieldProviders.prefetch({}), ProjectCampaigns.prefetch({}))
  ).pipe(Stream.drain)
);

const nextWalletStart = ({
  walletStart,
}: Readonly<{ walletStart: number }>) => ({
  walletStart: walletStart + 1,
  walletStartFailed: false,
});

/** Checks the API's health again now, from the maintenance notice. */
export class CheckHealth extends Command.Service<CheckHealth>()(
  "@stakekit/widget/app/CheckHealth",
  { invalidates: () => [WidgetHealth] }
) {
  static readonly layer = this.toLayer(() => Effect.void);
}

/**
 * One Widget Instance (spec §4, §7): it hosts the shared instance state,
 * polls the API's health, and shows the under-maintenance screen in place
 * of the Layout while the API is down. The wallet scope stays mounted under
 * it, so a wallet request in flight still ends in the Transaction Workflow
 * that asked for it. A start of the wallets that failed can be repeated, from
 * the unavailable notice or as maintenance ends: each start is a wallet scope
 * of its own, and a failed one releases what it acquired as it fails.
 */
export const WidgetInstanceNoDeps = Html.component({
  name: "WidgetInstanceRoot",
  props: Schema.Struct({
    ...InstanceProps.fields,
    /** The host's latest `switchChain`, which the wallet scope runs. */
    switchRequest: SwitchRequestSchema,
  }),
  model: Schema.Struct({
    /** The Layout the root knows of: the mounted one, then each reported. */
    layout: WidgetLayoutSchema,
    /** The page shown, which the next Layout starts on. */
    path: Schema.String,
    underMaintenance: Schema.Boolean,
    /** Which start of the wallets this is; it keys the wallet scope. */
    walletStart: Schema.Number,
    walletStartFailed: Schema.Boolean,
  }),
  message: WidgetInstanceMessage,
  events: InstanceEvents,
  reads: {
    instance: {
      provider: WidgetInstanceKey,
      onChange: ({ configuration: { layout } }) =>
        WidgetInstanceMessage.ChangedLayout({ layout }),
    },
  },
  queries: {
    health: {
      query: WidgetHealth,
      args: () => ({}),
      onChange: (health) =>
        WidgetInstanceMessage.ChangedHealth({
          underMaintenance: isUnderMaintenance(health),
        }),
    },
  },
}).make({
  init: ($) => ({
    layout: $.props.seed.configuration.layout,
    path: initialPath($.props.seed),
    underMaintenance: false,
    walletStart: 0,
    walletStartFailed: false,
  }),
  update: {
    ChangedLayout: ($, { layout }) =>
      layout === $.model.layout
        ? $.model
        : $.evolve({ layout }).emit(InstanceEvents.ChangedLayout({ layout })),
    ChangedPath: ($, { path }) => $.evolve({ path }),
    PressedCheckHealth: ($) => $.run(CheckHealth.make().pipe(Command.asNoop)),
    // An outage that failed the wallets' start is over with the maintenance.
    ChangedHealth: ($, { underMaintenance }) =>
      $.model.underMaintenance && !underMaintenance && $.model.walletStartFailed
        ? $.evolve({ underMaintenance, ...nextWalletStart($.model) })
        : $.evolve({ underMaintenance }),
    Failed: ($, { message }) => $.emit(InstanceEvents.Failed({ message })),
    FailedWalletStart: ($) => $.evolve({ walletStartFailed: true }),
    RequestedWalletStart: ($) => $.evolve(nextWalletStart($.model)),
    ChangedChainState: ($, { chainState }) =>
      $.emit(InstanceEvents.ChangedChainState({ chainState })),
  },
  subscriptions: ({ props, model }) => [
    !model.underMaintenance &&
      initialPath(props.seed) === CompactRoute.Earn.href() &&
      prefetchEarn,
    Subscription.make(
      "path",
      Stream.unwrap(WidgetHistory.useSync((history) => history.current)).pipe(
        Stream.map((path) => WidgetInstanceMessage.ChangedPath({ path }))
      )
    ),
  ],
  view: (h, { path, underMaintenance, walletStart }) => {
    const { configuration, translator } = h.reads.instance;
    const { t } = translator;
    return Box(h).children(
      WalletScope(h, {
        key: `wallets:${walletStart}`,
        props: {
          layout: configuration.layout,
          initialPath: pathInLayout(configuration.layout, path),
          switchRequest: h.props.switchRequest,
          underMaintenance,
        },
        onEmit: {
          Failed: ({ message }) => WidgetInstanceMessage.Failed({ message }),
          FailedStart: () => WidgetInstanceMessage.FailedWalletStart(),
          RequestedStart: () => WidgetInstanceMessage.RequestedWalletStart(),
          ChangedChainState: ({ chainState }) =>
            WidgetInstanceMessage.ChangedChainState({ chainState }),
        },
        // A wallet failure after the wallets started, such as a broken
        // Wallet Runtime invariant, is a widget failure, as today.
        onFailure: () =>
          WidgetInstanceMessage.Failed({ message: walletFailure }),
      }),
      underMaintenance &&
        ShellNotice(h, {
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
        }),
      // Beside the wallet scope, whose services build in the background and
      // may fail, as when the API refuses the user's region: the geo-block
      // notice, help and rich errors work meanwhile. It stays through
      // maintenance, which opens help too, and remembers what was dismissed.
      GlobalModals(h, { key: "global-modals", props: { underMaintenance } })
    );
  },
});

/** A Widget Instance with every service it provides once (spec §4). */
export const WidgetInstance = Component.provide(
  Component.provide(WidgetInstanceNoDeps, [
    {
      provider: WidgetInstanceState,
      props: ({ seed, translator }: typeof InstanceProps.Type) => ({
        seed,
        translator,
      }),
    },
    WalletModalState,
    KycVerifications,
  ]),
  ({ seed }) =>
    Layer.mergeAll(CheckKycStatus.layer, CheckHealth.layer).pipe(
      Layer.provideMerge(instanceLayer),
      Layer.provideMerge(
        Layer.merge(
          Layer.succeed(WidgetConfigService, seed.service),
          WidgetHistory.layer(initialPath(seed))
        )
      )
    )
);
