import { Duration, Effect, Layer, Schema, Stream, Predicate } from "effect";
import {
  Command,
  Component,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { WalletRoutingId } from "../../../domain/wallet/network.ts";
import { canAskHostToConnect } from "../../../services/config/external-provider-snapshot.ts";
import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { walletChainIcon } from "../../../services/wallet/wallet-chain-icons.ts";
import {
  WalletChainSelection,
  WalletChainSelectionState,
} from "../../../services/wallet/wallet-chain-selection.ts";
import type { Chain } from "../../../services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import {
  Box,
  Notice,
  PickerTrigger,
  SelectSheet,
  Stack,
} from "../../../ui/index.ts";
import {
  LeaveConfirmationDialog,
  leaveGuardedSubscription,
} from "../../leave-confirmation/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import { networkPickerGroups } from "../model/network-picker.ts";
import {
  unsupportedNetworkBody,
  unsupportedNetworkRecovery,
} from "../model/network-recovery.ts";
import { resolveWalletIcon } from "../model/wallet-icon.ts";
import type { WalletShare } from "../model/wallet-share.ts";
import { ConnectHostWallet } from "./connect-host-wallet.ts";
import { pairingLinkSubscription } from "./pairing-link.ts";
import { WalletIcon } from "./wallet-icon.ts";
import { WalletKey } from "./wallet-key.ts";

const ChainSchema = opaque(
  "Chain",
  (value: unknown): value is Chain =>
    Predicate.isObjectOrArray(value) && "id" in value
);

/** How long a switch runs before its row asks to confirm it in the wallet. */
const confirmPromptDelay = Duration.millis(400);

const ConfirmPromptMessage = UiSchema.TaggedEnum({
  ChangedPending: {},
  OutlivedDelay: { chainId: WalletRoutingId },
});

/**
 * Whether the pending switch has run long enough to ask for the wallet's
 * confirmation, so a switch the wallet makes at once never shows it; each
 * switch waits again. Headless: `chainSheet` draws it.
 */
const ConfirmPrompt = Html.component({
  name: "ConfirmPrompt",
  props: Schema.Struct({ pendingChainId: Schema.UndefinedOr(WalletRoutingId) }),
  model: Schema.Struct({
    promptedChainId: Schema.UndefinedOr(WalletRoutingId),
  }),
  message: ConfirmPromptMessage,
}).make({
  init: () => ({ promptedChainId: undefined }),
  onPropsChange: (props, previous) =>
    props.pendingChainId === previous.pendingChainId
      ? undefined
      : ConfirmPromptMessage.ChangedPending(),
  update: {
    ChangedPending: ($) => $.evolve({ promptedChainId: undefined }),
    OutlivedDelay: ($, { chainId }) =>
      chainId === $.props.pendingChainId
        ? $.evolve({ promptedChainId: chainId })
        : $.model,
  },
  subscriptions: ({ props, model }) =>
    props.pendingChainId === undefined || model.promptedChainId !== undefined
      ? []
      : [
          Subscription.make("delay", props.pendingChainId, (chainId) =>
            Stream.fromEffect(
              Effect.sleep(confirmPromptDelay).pipe(
                Effect.as(ConfirmPromptMessage.OutlivedDelay({ chainId }))
              )
            )
          ),
        ],
  parts: ({ props }, model) => ({
    prompted:
      props.pendingChainId !== undefined &&
      model.promptedChainId === props.pendingChainId,
  }),
});

/**
 * The network picker (spec §6): the connected network, then the networks
 * and the testnets, filtered by name. It stays open while a chosen network
 * is confirmed in the wallet: its row turns a spinner at once, and asks to
 * confirm in the wallet only once the switch outlasts `confirmPromptDelay`.
 * A failed switch stays marked on its row until the row is chosen again,
 * which retries it. Choosing the connected network asks to close the picker.
 */
const chainSheet = <M>(
  h: Html.H<M>,
  options: Readonly<{
    translator: Translator;
    open: boolean;
    chains: ReadonlyArray<Chain>;
    currentChainId: number | null;
    accountRequired: ReadonlySet<number> | undefined;
    selection: typeof WalletChainSelectionState.Type;
    /** Unset without networks to choose here: only the notice shows. */
    query: string | undefined;
    notice?: View.Content<M> | undefined;
    /** A button under the networks, such as disconnecting the wallet. */
    footer?: Readonly<{ label: string; onPress: NoInfer<M> }> | undefined;
    onQuery: (query: string) => M;
    onClose: NoInfer<M>;
    onSelect: (chainId: WalletRoutingId) => M;
    /**
     * Hidden, without closing, while the Leave Confirmation asks over it, or
     * the wallet picker shows the pairing link a switch needs.
     */
    suspended: boolean;
  }>
) => {
  const { t } = options.translator;
  const {
    currentChainId,
    selection: { pendingChainId, failedChainId },
  } = options;
  const groupLabels = {
    Current: t("chain_modal.groups.current"),
    Networks: t("chain_modal.groups.networks"),
    Testnets: t("chain_modal.groups.testnets"),
  } as const;
  const option = (chain: Chain, prompted: boolean) => {
    const selected = currentChainId === chain.id;
    const endStatus = (() => {
      if (pendingChainId === chain.id) {
        return {
          busy: true,
          label: prompted ? t("wallet_modal.confirm") : undefined,
        };
      }
      if (failedChainId === chain.id) {
        return {
          label: t("wallet_modal.switch_failed"),
          tone: "danger",
        } as const;
      }
      return undefined;
    })();
    return {
      id: String(chain.id),
      title: chain.name,
      testId: `wallet-chain-${chain.id}`,
      leading: WalletIcon(h, {
        key: `chain-${chain.id}`,
        props: {
          source: walletChainIcon(chain).iconUrl ?? undefined,
          name: chain.name,
          shape: "round",
          size: "sm",
        },
      }),
      endStatus,
      subtitle:
        options.accountRequired?.has(chain.id) && !selected
          ? t("chain_modal.disabled_chain_info")
          : undefined,
    };
  };
  return ConfirmPrompt(h, {
    key: "wallet-chain-confirm",
    props: { pendingChainId },
    view: ({ prompted }) =>
      SelectSheet(h, {
        key: "wallet-chain-dialog",
        open: options.open,
        onClose: options.onClose,
        density: "condensed",
        suspended: options.suspended,
        testIds: { container: "wallet-chain-dialog" },
        title: t("wallet_modal.network"),
        closeLabel: t("wallet_modal.close"),
        listLabel: t("wallet_modal.network"),
        ...(options.notice === undefined ? {} : { notice: options.notice }),
        ...(options.query === undefined
          ? {}
          : {
              search: {
                value: options.query,
                onChange: options.onQuery,
                label: t("chain_modal.search"),
                placeholder: t("chain_modal.search"),
                clearLabel: t("shared.clear_search"),
              },
              empty: { title: t("chain_modal.no_results") },
            }),
        groups: networkPickerGroups({
          chains: options.chains,
          currentChainId,
          query: options.query ?? "",
        }).map((group) => ({
          key: group.kind,
          label: groupLabels[group.kind],
          options: group.chains.map((chain) => option(chain, prompted)),
        })),
        selectedId:
          currentChainId === null ? undefined : String(currentChainId),
        onSelect: (id) => {
          const chain = options.chains.find((each) => String(each.id) === id);
          return chain === undefined
            ? options.onClose
            : options.onSelect(chain.id);
        },
        footer:
          options.footer === undefined
            ? undefined
            : [{ ...options.footer, variant: "secondary" }],
      }),
  });
};

/** Opens the header's network dialog. */
export class OpenChainDialog extends Command.Service<OpenChainDialog>()(
  "@stakekit/widget/features/wallet/OpenChainDialog"
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const modal = yield* WalletModal;
      const tracking = yield* TrackingService;
      return () =>
        tracking
          .trackEvent(trackEventDetail("Chain modal opened"))
          .pipe(Effect.andThen(modal.chainOpen.set(true)));
    })
  );
}

/** Closes the header's network dialog, interrupting a selection in it. */
export class CloseChainDialog extends Command.Service<CloseChainDialog>()(
  "@stakekit/widget/features/wallet/CloseChainDialog"
) {
  static readonly layer = this.toLayer(
    Effect.map(WalletModal, (modal) => () => modal.closeChain)
  );
}

/**
 * Selects a network in the header's network dialog: closing the dialog
 * interrupts it, a selection that lands closes the dialog. A switch that
 * fails stays marked on its row (`WalletChainSelection`); only a broken Wallet
 * Runtime fails the command, which the page shows as such.
 */
export class SelectChain extends Command.Service<SelectChain>()(
  "@stakekit/widget/features/wallet/SelectChain",
  // The chain switch permit decides whether a repeated selection switches.
  { args: { chainId: WalletRoutingId }, mode: "concurrent" }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletChainSelection,
      (selection) =>
        ({ chainId }) =>
          selection.select(chainId).pipe(Effect.ignore({ log: true }))
    )
  );
}

const selectionOf = (wallet: WalletShare, chainId: WalletRoutingId) =>
  wallet.choices.chains.some(({ id }) => id === chainId)
    ? SelectChain.make({ chainId })
    : null;

/** Disconnects the wallet; the wallet service closes the network dialog. */
export class DisconnectWallet extends Command.Service<DisconnectWallet>()(
  "@stakekit/widget/features/wallet/DisconnectWallet"
) {
  static readonly layer = this.toLayer(
    Effect.map(WalletService, (wallet) => () => wallet.logout)
  );
}

const selectionStream = Stream.unwrap(
  WalletChainSelection.useSync((chainSelection) => chainSelection.selection)
).pipe(
  // A broken Wallet Runtime invariant is a widget failure, as today.
  Stream.orDie
);

export const ChainModalMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedSelection: { selection: WalletChainSelectionState },
  ChangedWallet: { chain: Schema.NullOr(ChainSchema) },
  ResolvedIcon: {
    chainId: WalletRoutingId,
    src: Schema.UndefinedOr(Schema.String),
  },
  PressedTrigger: {},
  RequestedClose: {},
  ChangedQuery: { query: Schema.String },
  ChoseChain: { chainId: WalletRoutingId },
  PressedDisconnect: {},
  ChangedPairing: { pairing: Schema.Boolean },
  ChangedLeaveGuarded: { guarded: Schema.Boolean, requestOpen: Schema.Boolean },
  ConfirmedLeave: {},
  CancelledLeave: {},
});

/** What the network pill or dialog does once the user answers its Leave Confirmation. */
const HeldChainAction = Schema.Union([
  Schema.TaggedStruct("ConnectHost", {}),
  Schema.TaggedStruct("Disconnect", {}),
  Schema.TaggedStruct("SelectChain", { chainId: WalletRoutingId }),
]);

/**
 * The wallet header's network pill and the network dialog it opens, while
 * a wallet is on a network. On one the Widget does not support, the pill
 * says so and the dialog offers the wallet's way back, and to disconnect a
 * wallet the user can disconnect. `size` sizes the pill to its header's
 * row. The wallet modal service keeps whether the dialog is open. Switching
 * networks or disconnecting would end a leave-guarded Execution, so it asks
 * first (Leave Confirmation); staying returns to the dialog. A host that can
 * be asked for an account (`canAskHostToConnect`) is, in place of the dialog.
 */
const ChainModalNoDeps = Html.component({
  name: "ChainModal",
  props: Schema.Struct({ size: Schema.Literals(["sm", "tabs"]) }),
  model: Schema.Struct({
    open: Schema.Boolean,
    /**
     * Whether the dialog follows the service's open flag yet: only the pill
     * opens it, so an open flag found at mount, left by a wallet that went
     * away, is closed instead (spec §15).
     */
    following: Schema.Boolean,
    query: Schema.String,
    selection: WalletChainSelectionState,
    /** The connected network, when the wallet's connector offers it. */
    chain: Schema.NullOr(ChainSchema),
    /** The connected network's icon, once resolved. */
    icon: Schema.NullOr(
      Schema.Struct({
        chainId: WalletRoutingId,
        src: Schema.UndefinedOr(Schema.String),
      })
    ),
    /** Ending a Transaction Flow's Execution would abandon work under way. */
    guarded: Schema.Boolean,
    /** Its wallet could still send what it was asked for. */
    requestOpen: Schema.Boolean,
    /** What the Leave Confirmation asks about, until the user answers. */
    held: Schema.NullOr(HeldChainAction),
    /** The wallet picker shows a pairing link, such as for a switch. */
    pairing: Schema.Boolean,
  }),
  message: ChainModalMessage,
  reads: {
    wallet: {
      provider: WalletKey,
      onChange: ({ choices }) =>
        ChainModalMessage.ChangedWallet({ chain: choices.currentChain }),
    },
    instance: WidgetInstanceKey,
  },
}).make({
  init: () => ({
    open: false,
    following: false,
    query: "",
    selection: {},
    chain: null,
    icon: null,
    guarded: false,
    requestOpen: false,
    held: null,
    pairing: false,
  }),
  update: {
    ChangedOpen: ($, { open }) => {
      if ($.model.following) return $.evolve({ open });
      const following = $.evolve({ following: true });
      return open ? following.run(CloseChainDialog.make()) : following;
    },
    ChangedWallet: ($, { chain }) => $.evolve({ chain }),
    ChangedSelection: ($, { selection }) => $.evolve({ selection }),
    ResolvedIcon: ($, { chainId, src }) => $.evolve({ icon: { chainId, src } }),
    ChangedPairing: ($, { pairing }) => $.evolve({ pairing }),
    PressedTrigger: ($) => {
      const { externalProviders } = $.reads.instance.configuration;
      if (!canAskHostToConnect(externalProviders)) {
        return $.run(OpenChainDialog.make());
      }
      return $.model.guarded
        ? $.evolve({ held: { _tag: "ConnectHost" } })
        : $.run(ConnectHostWallet.make());
    },
    RequestedClose: ($) => $.run(CloseChainDialog.make()),
    ChangedQuery: ($, { query }) => $.evolve({ query }),
    ChoseChain: ($, { chainId }) => {
      if (chainId === $.reads.wallet.connection.chain?.id) {
        return $.run(CloseChainDialog.make());
      }
      const command = selectionOf($.reads.wallet, chainId);
      if (command === null) return $.model;
      return $.model.guarded
        ? $.evolve({ held: { _tag: "SelectChain", chainId } })
        : $.run(command);
    },
    PressedDisconnect: ($) =>
      $.model.guarded
        ? $.evolve({ held: { _tag: "Disconnect" } })
        : $.run(DisconnectWallet.make()),
    // Once nothing is guarded the question no longer applies.
    ChangedLeaveGuarded: ($, { guarded, requestOpen }) =>
      $.evolve({
        guarded,
        requestOpen,
        held: guarded ? $.model.held : null,
      }),
    ConfirmedLeave: ($) => {
      const { held } = $.model;
      if (held === null) return $.model;
      const answered = $.evolve({ held: null });
      if (held._tag === "ConnectHost") {
        return answered.run(ConnectHostWallet.make());
      }
      if (held._tag === "Disconnect") {
        return answered.run(DisconnectWallet.make());
      }
      const command = selectionOf($.reads.wallet, held.chainId);
      return command === null ? answered : answered.run(command);
    },
    CancelledLeave: ($) => $.evolve({ held: null }),
  },
  subscriptions: ({ model: { chain } }) => [
    Subscription.make(
      "open",
      Stream.unwrap(
        WalletModal.useSync((modal) => modal.chainOpen.changes)
      ).pipe(Stream.map((open) => ChainModalMessage.ChangedOpen({ open })))
    ),
    leaveGuardedSubscription((guard) =>
      ChainModalMessage.ChangedLeaveGuarded(guard)
    ),
    pairingLinkSubscription((link) =>
      ChainModalMessage.ChangedPairing({ pairing: link !== null })
    ),
    Subscription.make(
      "selection",
      selectionStream.pipe(
        Stream.map((selection) =>
          ChainModalMessage.ChangedSelection({ selection })
        )
      )
    ),
    chain !== null &&
      Subscription.make("icon", chain.id, (chainId) =>
        Stream.fromEffect(
          resolveWalletIcon(walletChainIcon(chain).iconUrl)
        ).pipe(
          Stream.map((src) => ChainModalMessage.ResolvedIcon({ chainId, src }))
        )
      ),
  ],
  view: (h, model) => {
    const { connection, choices } = h.reads.wallet;
    const { translator } = h.reads.instance;
    const { t } = translator;
    const recovery = unsupportedNetworkRecovery(
      h.reads.wallet,
      h.reads.instance.configuration.initialChain
    );
    const chain = connection.network === null ? null : connection.chain;
    if (chain === null && recovery === null) return Box(h);
    const wrongNetwork = choices.currentChain === null;
    const listed = recovery === null || recovery._tag === "SwitchChain";
    const recoverable = recovery?._tag === "SwitchChain" ? recovery.chains : [];
    return Stack(h, { direction: "row" }).children(
      PickerTrigger(h, {
        size: h.props.size,
        testId: "wallet-chain-trigger",
        pickerKey: "wallet-chain-dialog",
        label: chain?.name ?? t("wallet_modal.unsupported_network.title"),
        logo:
          chain === null
            ? undefined
            : {
                src:
                  model.icon?.chainId === chain.id ? model.icon.src : undefined,
              },
        onPress: ChainModalMessage.PressedTrigger(),
      }),
      chainSheet(h, {
        translator,
        open: model.open,
        chains: recovery === null ? choices.chains : recoverable,
        currentChainId: chain?.id ?? null,
        accountRequired: choices.accountRequired,
        selection: model.selection,
        query: listed ? model.query : undefined,
        notice: wrongNetwork
          ? Notice(h, {
              tone: "warning",
              body:
                recovery === null
                  ? t("wallet_modal.wrong_network")
                  : unsupportedNetworkBody(translator, recovery),
            })
          : undefined,
        footer:
          wrongNetwork && choices.canDisconnect
            ? {
                label: t("wallet_modal.disconnect"),
                onPress: ChainModalMessage.PressedDisconnect(),
              }
            : undefined,
        onQuery: (query) => ChainModalMessage.ChangedQuery({ query }),
        onClose: ChainModalMessage.RequestedClose(),
        onSelect: (chainId) => ChainModalMessage.ChoseChain({ chainId }),
        suspended: model.held !== null || model.pairing,
      }),
      LeaveConfirmationDialog(h, {
        translator,
        open: model.held !== null,
        resumable: false,
        requestOpen: model.requestOpen,
        onLeave: ChainModalMessage.ConfirmedLeave(),
        onStay: ChainModalMessage.CancelledLeave(),
      })
    );
  },
});

export const ChainModal = Component.provide(
  ChainModalNoDeps,
  Layer.mergeAll(
    OpenChainDialog.layer,
    CloseChainDialog.layer,
    SelectChain.layer,
    ConnectHostWallet.layer,
    DisconnectWallet.layer
  )
);

/**
 * Selects a network in a picker other than the header's, in a selection
 * that lasts as long as the run: the picker's unmount, or the next
 * selection, interrupts it and clears its pending or failed state.
 */
export class SelectChainHere extends Command.Service<SelectChainHere>()(
  "@stakekit/widget/features/wallet/SelectChainHere",
  {
    args: {
      chainId: WalletRoutingId,
      intent: Schema.Literals(["Picker", "Recovery"]),
    },
    mode: "switch",
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletChainSelection,
      (selection) => (request) =>
        selection.selectScoped(request).pipe(Effect.ignore({ log: true }))
    )
  );
}

export const WalletChainPickerMessage = UiSchema.TaggedEnum({
  ChangedSelection: { selection: WalletChainSelectionState },
  ChangedPairing: { pairing: Schema.Boolean },
  ChangedQuery: { query: Schema.String },
  RequestedClose: {},
  ChoseChain: { chainId: WalletRoutingId },
});

export const WalletChainPickerEvents = UiSchema.TaggedEnum({
  Closed: {},
});

/**
 * The network dialog limited to `chains`, for a surface that needs the
 * wallet on one of them, such as Earn on an unsupported network. Mount it
 * while it shows: it owns the selections made in it, and its unmount
 * interrupts a pending one.
 */
const WalletChainPickerNoDeps = Html.component({
  name: "WalletChainPicker",
  props: Schema.Struct({ chains: Schema.Array(ChainSchema) }),
  model: Schema.Struct({
    query: Schema.String,
    selection: WalletChainSelectionState,
    /** The wallet picker shows the pairing link a selection needs. */
    pairing: Schema.Boolean,
  }),
  message: WalletChainPickerMessage,
  events: WalletChainPickerEvents,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => ({ query: "", selection: {}, pairing: false }),
  update: {
    ChangedSelection: ($, { selection }) => $.evolve({ selection }),
    ChangedPairing: ($, { pairing }) => $.evolve({ pairing }),
    ChangedQuery: ($, { query }) => $.evolve({ query }),
    RequestedClose: ($) => $.emit(WalletChainPickerEvents.Closed()),
    ChoseChain: ($, { chainId }) => {
      if (chainId === $.reads.wallet.connection.chain?.id) {
        return $.emit(WalletChainPickerEvents.Closed());
      }
      return $.props.chains.some(({ id }) => id === chainId)
        ? $.run(SelectChainHere.make({ chainId, intent: "Picker" }))
        : $.model;
    },
  },
  subscriptions: () => [
    Subscription.make(
      "selection",
      selectionStream.pipe(
        Stream.map((selection) =>
          WalletChainPickerMessage.ChangedSelection({ selection })
        )
      )
    ),
    pairingLinkSubscription((link) =>
      WalletChainPickerMessage.ChangedPairing({ pairing: link !== null })
    ),
  ],
  view: (h, model) =>
    chainSheet(h, {
      translator: h.reads.instance.translator,
      open: true,
      chains: h.props.chains,
      currentChainId: h.reads.wallet.connection.chain?.id ?? null,
      accountRequired: h.reads.wallet.choices.accountRequired,
      selection: model.selection,
      query: model.query,
      onQuery: (query) => WalletChainPickerMessage.ChangedQuery({ query }),
      onClose: WalletChainPickerMessage.RequestedClose(),
      onSelect: (chainId) => WalletChainPickerMessage.ChoseChain({ chainId }),
      suspended: model.pairing,
    }),
});

export const WalletChainPicker = Component.provide(
  WalletChainPickerNoDeps,
  SelectChainHere.layer
);
