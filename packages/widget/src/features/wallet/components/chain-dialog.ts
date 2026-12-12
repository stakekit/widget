import { Effect, Layer, Schema, Stream, Predicate } from "effect";
import {
  Command,
  Component,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import { Html } from "effect/ui/html";

import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { walletChainIcon } from "../../../services/wallet/wallet-chain-icons.ts";
import { WalletChainSelection } from "../../../services/wallet/wallet-chain-selection.ts";
import { shouldShowDisconnect } from "../../../services/wallet/wallet-connectors.ts";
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
import { resolveWalletIcon } from "../model/wallet-icon.ts";
import type { WalletShare } from "../model/wallet-share.ts";
import { WalletIcon } from "./wallet-icon.ts";
import { WalletKey } from "./wallet-key.ts";

const ChainSchema = opaque(
  "Chain",
  (value: unknown): value is Chain =>
    Predicate.isObjectOrArray(value) && "id" in value
);

/** A switch in flight or the last that failed; see `WalletChainSelection`. */
const ChainSelection = Schema.Struct({
  pendingChainId: Schema.optional(Schema.Number),
  failedChainId: Schema.optional(Schema.Number),
});

type ChainSelection = typeof ChainSelection.Type;

/**
 * The networks a connected wallet can pick, Ledger accounts' networks still
 * without an account last, and those networks' ids.
 */
const pickableChains = ({ connection, ledger }: WalletShare) => {
  const disabledChainIds = new Set(ledger.disabledChains.map(({ id }) => id));
  return {
    chains: [
      ...connection.connectorChains.filter(
        (chain) => !disabledChainIds.has(chain.id)
      ),
      ...ledger.disabledChains,
    ],
    disabledChainIds,
  };
};

/**
 * The network picker (spec §6): the connected network, then the networks
 * and the testnets, filtered by name. It stays open while a chosen network
 * is confirmed in the wallet; choosing the connected one asks to close it.
 */
const chainSheet = <M>(
  h: Html.H<M>,
  options: Readonly<{
    translator: Translator;
    open: boolean;
    chains: ReadonlyArray<Chain>;
    currentChainId: number | null;
    disabledChainIds: ReadonlySet<number>;
    selection: ChainSelection;
    query: string;
    notice?: View.Content<M> | undefined;
    /** A button under the networks, such as disconnecting the wallet. */
    footer?: Readonly<{ label: string; onPress: NoInfer<M> }> | undefined;
    onQuery: (query: string) => M;
    onClose: NoInfer<M>;
    onSelect: (chainId: number) => M;
    /** Hidden, without closing, while the Leave Confirmation asks over it. */
    suspended?: boolean;
  }>
) => {
  const { t } = options.translator;
  const { currentChainId, selection } = options;
  const groupLabels = {
    Current: t("chain_modal.groups.current"),
    Networks: t("chain_modal.groups.networks"),
    Testnets: t("chain_modal.groups.testnets"),
  } as const;
  const option = (chain: Chain) => {
    const selected = currentChainId === chain.id;
    const failed = !selected && selection.failedChainId === chain.id;
    const pending = !selected && selection.pendingChainId === chain.id;
    const badge = (() => {
      if (failed) {
        return {
          label: t("wallet_modal.confirm_error"),
          tone: "danger",
          announce: true,
        } as const;
      }
      if (pending) {
        return {
          label: t("wallet_modal.confirm"),
          tone: "warning",
          announce: true,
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
      badges: badge === undefined ? undefined : [badge],
      subtitle:
        options.disabledChainIds.has(chain.id) && !selected && !badge
          ? t("chain_modal.disabled_chain_info")
          : undefined,
    };
  };
  return SelectSheet(h, {
    key: "wallet-chain-dialog",
    open: options.open,
    onClose: options.onClose,
    density: "condensed",
    ...(options.suspended === undefined
      ? {}
      : { suspended: options.suspended }),
    testIds: { container: "wallet-chain-dialog" },
    title: t("wallet_modal.network"),
    closeLabel: t("wallet_modal.close"),
    listLabel: t("wallet_modal.network"),
    ...(options.notice === undefined ? {} : { notice: options.notice }),
    search: {
      value: options.query,
      onChange: options.onQuery,
      label: t("chain_modal.search"),
      placeholder: t("chain_modal.search"),
      clearLabel: t("shared.clear_search"),
    },
    empty: { title: t("chain_modal.no_results") },
    groups: networkPickerGroups({
      chains: options.chains,
      currentChainId,
      query: options.query,
    }).map((group) => ({
      key: group.kind,
      label: groupLabels[group.kind],
      options: group.chains.map(option),
    })),
    selectedId: currentChainId === null ? undefined : String(currentChainId),
    onSelect: (id) => options.onSelect(Number(id)),
    footer:
      options.footer === undefined
        ? undefined
        : [{ ...options.footer, variant: "secondary" }],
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

const SelectionArgs = {
  chain: ChainSchema,
  /** A Ledger network still without an account adds one. */
  addLedgerAccount: Schema.Boolean,
};

/**
 * Selects a network in the header's network dialog: closing the dialog
 * interrupts it, a selection that lands closes the dialog.
 */
export class SelectChain extends Command.Service<SelectChain>()(
  "@stakekit/widget/features/wallet/SelectChain",
  // The chain switch permit decides whether a repeated selection switches.
  { args: SelectionArgs, mode: "concurrent" }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const selection = yield* WalletChainSelection;
      const tracking = yield* TrackingService;
      return (input) =>
        (input.addLedgerAccount
          ? tracking.trackEvent(trackEventDetail("Add ledger account clicked"))
          : Effect.void
        ).pipe(Effect.andThen(selection.select(input)), Effect.orDie);
    })
  );
}

/**
 * Selecting `chainId` in the header's network dialog, for `wallet`; null
 * for a network it cannot pick.
 */
const selectionOf = (wallet: WalletShare, chainId: number) => {
  const { chains, disabledChainIds } = pickableChains(wallet);
  const chain = chains.find(({ id }) => id === chainId);
  return chain === undefined
    ? null
    : SelectChain.make({
        chain,
        addLedgerAccount: disabledChainIds.has(chainId),
      });
};

/** Disconnects the wallet; the wallet service closes the network dialog. */
export class DisconnectWallet extends Command.Service<DisconnectWallet>()(
  "@stakekit/widget/features/wallet/DisconnectWallet"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) => () => wallet.logout.pipe(Effect.orDie)
    )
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
  ChangedSelection: { selection: ChainSelection },
  ChangedWallet: { chain: Schema.NullOr(ChainSchema) },
  ResolvedIcon: {
    chainId: Schema.Number,
    src: Schema.UndefinedOr(Schema.String),
  },
  PressedTrigger: {},
  RequestedClose: {},
  ChangedQuery: { query: Schema.String },
  ChoseChain: { chainId: Schema.Number },
  PressedDisconnect: {},
  ChangedLeaveGuarded: { guarded: Schema.Boolean },
  ConfirmedLeave: {},
  CancelledLeave: {},
});

/** What the network dialog does once the user answers its Leave Confirmation. */
const HeldChainAction = Schema.Union([
  Schema.TaggedStruct("Disconnect", {}),
  Schema.TaggedStruct("SelectChain", { chainId: Schema.Number }),
]);

/**
 * The wallet header's network pill and the network dialog it opens, while
 * a wallet is on a network. `size` sizes the pill to its header's row. The
 * wallet modal service keeps whether the dialog is open. Switching networks
 * or disconnecting would end a leave-guarded Execution, so it asks first
 * (Leave Confirmation); staying returns to the dialog.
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
    selection: ChainSelection,
    /** The connected network, when the wallet's connector offers it. */
    chain: Schema.NullOr(ChainSchema),
    /** The connected network's icon, once resolved. */
    icon: Schema.NullOr(
      Schema.Struct({
        chainId: Schema.Number,
        src: Schema.UndefinedOr(Schema.String),
      })
    ),
    /** Ending a Transaction Flow's Execution would abandon work under way. */
    guarded: Schema.Boolean,
    /** What the Leave Confirmation asks about, until the user answers. */
    held: Schema.NullOr(HeldChainAction),
  }),
  message: ChainModalMessage,
  reads: {
    wallet: {
      provider: WalletKey,
      onChange: ({ connection }) =>
        ChainModalMessage.ChangedWallet({
          chain:
            connection.connectorChains.find(
              ({ id }) => id === connection.chain?.id
            ) ?? null,
        }),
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
    held: null,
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
    PressedTrigger: ($) => $.run(OpenChainDialog.make()),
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
    ChangedLeaveGuarded: ($, { guarded }) =>
      $.evolve({ guarded, held: guarded ? $.model.held : null }),
    ConfirmedLeave: ($) => {
      const { held } = $.model;
      if (held === null) return $.model;
      const answered = $.evolve({ held: null });
      if (held._tag === "Disconnect") {
        return answered.run(DisconnectWallet.make());
      }
      const command = selectionOf($.reads.wallet, held.chainId);
      return command === null ? answered : answered.run(command);
    },
    CancelledLeave: ($) => $.evolve({ held: null }),
  },
  subscriptions: ({ model: { chain } }) => {
    return [
      Subscription.make(
        "open",
        Stream.unwrap(
          WalletModal.useSync((modal) => modal.chainOpen.changes)
        ).pipe(Stream.map((open) => ChainModalMessage.ChangedOpen({ open })))
      ),
      leaveGuardedSubscription((guarded) =>
        ChainModalMessage.ChangedLeaveGuarded({ guarded })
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
            Stream.map((src) =>
              ChainModalMessage.ResolvedIcon({ chainId, src })
            )
          )
        ),
    ];
  },
  view: (h, model) => {
    const wallet = h.reads.wallet;
    const { connection } = wallet;
    const { translator } = h.reads.instance;
    const { t } = translator;
    if (connection.network === null || connection.chain === null) {
      return Box(h);
    }
    const currentChain = connection.connectorChains.find(
      ({ id }) => id === connection.chain.id
    );
    const { chains, disabledChainIds } = pickableChains(wallet);
    const wrongNetwork = currentChain === undefined;
    return Stack(h, { direction: "row" }).children(
      PickerTrigger(h, {
        size: h.props.size,
        testId: "wallet-chain-trigger",
        pickerKey: "wallet-chain-dialog",
        label: connection.chain.name,
        logo: {
          src:
            model.icon?.chainId === connection.chain.id
              ? model.icon.src
              : undefined,
        },
        onPress: ChainModalMessage.PressedTrigger(),
      }),
      chainSheet(h, {
        translator,
        open: model.open,
        chains,
        currentChainId: connection.chain.id,
        disabledChainIds,
        selection: model.selection,
        query: model.query,
        notice: wrongNetwork
          ? Notice(h, {
              tone: "warning",
              body: t("wallet_modal.wrong_network"),
            })
          : undefined,
        footer:
          wrongNetwork &&
          connection.connector !== null &&
          shouldShowDisconnect(connection.connector)
            ? {
                label: t("wallet_modal.disconnect"),
                onPress: ChainModalMessage.PressedDisconnect(),
              }
            : undefined,
        onQuery: (query) => ChainModalMessage.ChangedQuery({ query }),
        onClose: ChainModalMessage.RequestedClose(),
        onSelect: (chainId) => ChainModalMessage.ChoseChain({ chainId }),
        suspended: model.held !== null,
      }),
      LeaveConfirmationDialog(h, {
        translator,
        open: model.held !== null,
        resumable: false,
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
  { args: SelectionArgs, mode: "switch" }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const chainSelection = yield* WalletChainSelection;
      const tracking = yield* TrackingService;
      return (input) =>
        Effect.scoped(
          Effect.gen(function* () {
            if (input.addLedgerAccount) {
              yield* tracking.trackEvent(
                trackEventDetail("Add ledger account clicked")
              );
            }
            const handle = yield* chainSelection.openScoped;
            yield* handle.select(input);
            // The selection's failed state shows until the picker goes.
            return yield* Effect.never;
          })
        ).pipe(Effect.orDie);
    })
  );
}

export const WalletChainPickerMessage = UiSchema.TaggedEnum({
  ChangedSelection: { selection: ChainSelection },
  ChangedQuery: { query: Schema.String },
  RequestedClose: {},
  ChoseChain: { chainId: Schema.Number },
});

export const WalletChainPickerEvents = UiSchema.TaggedEnum({
  Closed: {},
});

/**
 * The network dialog limited to `chains`, for a surface that needs the
 * wallet on one of them, such as the network-not-supported notice. Mount it
 * while it shows: it owns the selections made in it, and its unmount
 * interrupts a pending one.
 */
const WalletChainPickerNoDeps = Html.component({
  name: "WalletChainPicker",
  props: Schema.Struct({ chains: Schema.Array(ChainSchema) }),
  model: Schema.Struct({ query: Schema.String, selection: ChainSelection }),
  message: WalletChainPickerMessage,
  events: WalletChainPickerEvents,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
}).make({
  init: () => ({ query: "", selection: {} }),
  update: {
    ChangedSelection: ($, { selection }) => $.evolve({ selection }),
    ChangedQuery: ($, { query }) => $.evolve({ query }),
    RequestedClose: ($) => $.emit(WalletChainPickerEvents.Closed()),
    ChoseChain: ($, { chainId }) => {
      if (chainId === $.reads.wallet.connection.chain?.id) {
        return $.emit(WalletChainPickerEvents.Closed());
      }
      const chain = $.props.chains.find(({ id }) => id === chainId);
      const disabled = $.reads.wallet.ledger.disabledChains.some(
        ({ id }) => id === chainId
      );
      return chain === undefined
        ? $.model
        : $.run(SelectChainHere.make({ chain, addLedgerAccount: disabled }));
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
  ],
  view: (h, model) =>
    chainSheet(h, {
      translator: h.reads.instance.translator,
      open: true,
      chains: h.props.chains,
      currentChainId: h.reads.wallet.connection.chain?.id ?? null,
      disabledChainIds: new Set(
        h.reads.wallet.ledger.disabledChains.map(({ id }) => id)
      ),
      selection: model.selection,
      query: model.query,
      onQuery: (query) => WalletChainPickerMessage.ChangedQuery({ query }),
      onClose: WalletChainPickerMessage.RequestedClose(),
      onSelect: (chainId) => WalletChainPickerMessage.ChoseChain({ chainId }),
    }),
});

export const WalletChainPicker = Component.provide(
  WalletChainPickerNoDeps,
  SelectChainHere.layer
);
