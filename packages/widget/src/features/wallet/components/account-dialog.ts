import { Effect, Layer, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  GasTokenBalances,
  walletScopeGasTokenBalancesArgs,
} from "../../../queries/gas-token-balances/gas-token-balances.ts";
import { canAskHostToConnect } from "../../../services/config/external-provider-snapshot.ts";
import { explorerAddressUrl } from "../../../services/evm-rpc/evm-rpc.ts";
import { TrackingService } from "../../../services/tracking/tracking-service.ts";
import { trackEventDetail } from "../../../services/tracking/types.ts";
import { walletChainIcon } from "../../../services/wallet/wallet-chain-icons.ts";
import { WalletClipboard } from "../../../services/wallet/wallet-clipboard.ts";
import {
  sameWalletCommandIdentity,
  WalletCommandIdentity,
  walletCommandIdentity,
} from "../../../services/wallet/wallet-command-identity.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { formatAddress } from "../../../shared/lib/general.ts";
import { formatTokenAmountWithSymbol } from "../../../shared/lib/number-format.ts";
import {
  Button,
  Card,
  Divider,
  ExternalLink,
  Icon,
  IconButton,
  ListGroup,
  Modal,
  PickerTrigger,
  Stack,
  Text,
  TokenAvatar,
  VisuallyHidden,
} from "../../../ui/index.ts";
import {
  LeaveConfirmationDialog,
  leaveGuardedSubscription,
} from "../../leave-confirmation/views.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import type { WalletShare } from "../model/wallet-share.ts";
import { DisconnectWallet } from "./chain-dialog.ts";
import { ConnectHostWallet } from "./connect-host-wallet.ts";
import { WalletAlert } from "./wallet-alert.ts";
import { WalletIcon } from "./wallet-icon.ts";
import { WalletKey } from "./wallet-key.ts";

/** What the account pill or dialog does once the user answers its Leave Confirmation. */
const HeldAccountAction = Schema.Union([
  Schema.TaggedStruct("ConnectHost", {}),
  Schema.TaggedStruct("Disconnect", {}),
  Schema.TaggedStruct("SwitchAccount", { address: Schema.String }),
]);

export const AccountModalMessage = UiSchema.TaggedEnum({
  PressedTrigger: {},
  RequestedClose: {},
  PressedCopy: {},
  CopiedAddress: { owner: WalletCommandIdentity },
  /** Nothing was copied: no wallet is connected, or the clipboard refused. */
  FailedCopy: {},
  ExpiredCopy: { id: Schema.Number },
  PressedAccount: { address: Schema.String },
  SwitchedAccount: {},
  FailedSwitch: {},
  PressedDisconnect: {},
  ChangedLeaveGuarded: { guarded: Schema.Boolean, requestOpen: Schema.Boolean },
  ConfirmedLeave: {},
  CancelledLeave: {},
});

/** Reports the account dialog opening. */
export class TrackAccountDialog extends Command.Service<TrackAccountDialog>()(
  "@stakekit/widget/features/wallet/TrackAccountDialog"
) {
  static readonly layer = this.toLayer(
    Effect.map(
      TrackingService,
      (tracking) => () =>
        tracking.trackEvent(trackEventDetail("Account modal opened"))
    )
  );
}

/**
 * Copies the connected wallet's address; its result names the wallet it
 * copied.
 */
export class CopyAddress extends Command.Service<CopyAddress>()(
  "@stakekit/widget/features/wallet/CopyAddress",
  { success: AccountModalMessage }
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const wallet = yield* WalletService;
      const clipboard = yield* WalletClipboard;
      return () =>
        Effect.gen(function* () {
          const { connection } = yield* wallet.state;
          if (
            connection.address === null ||
            connection.status === "connecting"
          ) {
            return AccountModalMessage.FailedCopy();
          }
          yield* clipboard.copyAddress(connection.address);
          return AccountModalMessage.CopiedAddress({
            owner: walletCommandIdentity(connection),
          });
        }).pipe(Effect.orElseSucceed(() => AccountModalMessage.FailedCopy()));
    })
  );
}

/** Switches the Ledger Live connector to another of its accounts. */
export class SwitchAccount extends Command.Service<SwitchAccount>()(
  "@stakekit/widget/features/wallet/SwitchAccount",
  {
    args: { address: Schema.String, expected: WalletCommandIdentity },
    success: AccountModalMessage,
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) => (input) =>
        wallet.switchAccount(input).pipe(
          Effect.as(AccountModalMessage.SwitchedAccount()),
          Effect.catch((error) =>
            Effect.logWarning("The Ledger account was not switched").pipe(
              Effect.annotateLogs({ cause: error }),
              Effect.as(AccountModalMessage.FailedSwitch())
            )
          )
        )
    )
  );
}

/**
 * Switching to the Ledger account at `address`; null for an account the
 * wallet does not hold.
 */
const switchTo = ({ connection, choices }: WalletShare, address: string) =>
  choices.otherAccounts.includes(address)
    ? SwitchAccount.make({
        address,
        expected: walletCommandIdentity(connection),
      })
    : null;

/** How long "Copied!" shows after the latest copy. */
const copiedFor = "1500 millis";

/**
 * The wallet header's account pill and the account dialog it opens, while
 * a wallet is connected: the address to copy, the wallet it connected
 * through, its network and gas token balance, the Ledger account's others,
 * the explorer link and disconnecting. On a network the Widget does not
 * support it says so, without a balance or explorer link. Disconnecting or
 * switching accounts would end a leave-guarded Execution, so it asks first
 * (Leave Confirmation); staying returns to the dialog. The dialog closes once
 * the account switched, and says so when it could not. A host that can be
 * asked for an account (`canAskHostToConnect`) is, in place of the dialog.
 * `size` sizes the pill to its header's row.
 */
const AccountModalNoDeps = Html.component({
  name: "AccountModal",
  props: Schema.Struct({ size: Schema.Literals(["sm", "tabs"]) }),
  model: Schema.Struct({
    open: Schema.Boolean,
    /** The latest copy, until its feedback expires; ids restart its expiry. */
    copy: Schema.NullOr(
      Schema.Struct({ id: Schema.Number, owner: WalletCommandIdentity })
    ),
    copies: Schema.Number,
    /** Ending a Transaction Flow's Execution would abandon work under way. */
    guarded: Schema.Boolean,
    /** Its wallet could still send what it was asked for. */
    requestOpen: Schema.Boolean,
    /** What the Leave Confirmation asks about, until the user answers. */
    held: Schema.NullOr(HeldAccountAction),
    /** The last account chosen could not be switched to. */
    switchFailed: Schema.Boolean,
  }),
  message: AccountModalMessage,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: {
    // Read only while the dialog shows. A failure stays local: the balance
    // is a detail of the dialog, not something to interrupt the user with.
    balances: {
      query: GasTokenBalances,
      dropPrevious: true,
      args: ({ model, reads }) => {
        const { connection } = reads.wallet;
        return model.open &&
          connection.address !== null &&
          connection.network !== null
          ? walletScopeGasTokenBalancesArgs(connection)
          : undefined;
      },
    },
  },
}).make({
  init: () => ({
    open: false,
    copy: null,
    copies: 0,
    guarded: false,
    requestOpen: false,
    held: null,
    switchFailed: false,
  }),
  update: {
    PressedTrigger: ($) => {
      const { externalProviders } = $.reads.instance.configuration;
      if (!canAskHostToConnect(externalProviders)) {
        return $.evolve({ open: true, switchFailed: false }).run(
          TrackAccountDialog.make()
        );
      }
      return $.model.guarded
        ? $.evolve({ held: { _tag: "ConnectHost" } })
        : $.run(ConnectHostWallet.make());
    },
    RequestedClose: ($) => $.evolve({ open: false }),
    PressedCopy: ($) => $.run(CopyAddress.make()),
    CopiedAddress: ($, { owner }) =>
      $.evolve({
        copy: { id: $.model.copies + 1, owner },
        copies: $.model.copies + 1,
      }),
    FailedCopy: ($) => $.model,
    ExpiredCopy: ($, { id }) =>
      $.model.copy?.id === id ? $.evolve({ copy: null }) : $.model,
    PressedAccount: ($, { address }) => {
      const command = switchTo($.reads.wallet, address);
      if (command === null) return $.model;
      return $.model.guarded
        ? $.evolve({ held: { _tag: "SwitchAccount", address } })
        : $.evolve({ switchFailed: false }).run(command);
    },
    SwitchedAccount: ($) => $.evolve({ open: false }),
    FailedSwitch: ($) => $.evolve({ switchFailed: true }),
    PressedDisconnect: ($) =>
      $.model.guarded
        ? $.evolve({ held: { _tag: "Disconnect" } })
        : $.evolve({ open: false }).run(DisconnectWallet.make()),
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
      const answered = $.evolve({ held: null, switchFailed: false });
      if (held._tag === "ConnectHost")
        return answered.run(ConnectHostWallet.make());
      if (held._tag === "Disconnect")
        return answered.evolve({ open: false }).run(DisconnectWallet.make());
      const command = switchTo($.reads.wallet, held.address);
      return command === null ? answered : answered.run(command);
    },
    CancelledLeave: ($) => $.evolve({ held: null }),
  },
  subscriptions: ({ model: { copy } }) => [
    copy !== null &&
      Subscription.make("copied", copy.id, (id) =>
        Stream.fromEffect(
          Effect.sleep(copiedFor).pipe(
            Effect.as(AccountModalMessage.ExpiredCopy({ id }))
          )
        )
      ),
    leaveGuardedSubscription((guard) =>
      AccountModalMessage.ChangedLeaveGuarded(guard)
    ),
  ],
  view: (h, model) => {
    const { connection, choices } = h.reads.wallet;
    const { translator } = h.reads.instance;
    const { t } = translator;
    const { address } = connection;
    if (address === null) return Stack(h);
    const chain = connection.network === null ? null : connection.chain;
    const copied =
      model.copy !== null &&
      sameWalletCommandIdentity(
        model.copy.owner,
        walletCommandIdentity(connection)
      );
    const { otherAccounts, walletName } = choices;
    const displayAddress = formatAddress(address);
    const explorerUrl =
      chain === null ? null : explorerAddressUrl(chain, address);
    const balance = AsyncResult.isSuccess(h.queries.balances)
      ? h.queries.balances.value[0]
      : undefined;
    const actions = [
      explorerUrl !== null &&
        ExternalLink(h, {
          href: explorerUrl,
          label: t("wallet_modal.view_on_explorer"),
          newTabLabel: t("shared.opens_in_new_tab"),
          button: { share: true },
        }),
      choices.canDisconnect &&
        Button(h, {
          label: t("wallet_modal.disconnect"),
          testId: "wallet-account-disconnect",
          variant: "dangerOutline",
          iconStart: "DisconnectIcon",
          share: true,
          onPress: AccountModalMessage.PressedDisconnect(),
        }),
    ].filter((action) => action !== false);

    return Stack(h, { direction: "row" }).children(
      PickerTrigger(h, {
        size: h.props.size,
        testId: "wallet-account-trigger",
        pickerKey: "wallet-account-dialog",
        label: displayAddress,
        account: address,
        onPress: AccountModalMessage.PressedTrigger(),
      }),
      Modal(h, {
        props: {
          open: model.open,
          id: h.id("wallet-account-dialog"),
          title: t("wallet_modal.account"),
          closeLabel: t("wallet_modal.close"),
          testId: "wallet-account-dialog",
          initialFocus: "dialog",
          suspended: model.held !== null,
        },
        onEmit: {
          RequestedClose: () => AccountModalMessage.RequestedClose(),
          PressedBack: () => undefined,
        },
        slots: {
          body: [
            Card(h).children(
              Stack(h, { gap: 12 }).children(
                Stack(h, {
                  direction: "row",
                  align: "center",
                  gap: 12,
                }).children(
                  TokenAvatar(h, { account: address, size: "card" }),
                  Stack(h, { grow: true }).children(
                    Stack(h, {
                      direction: "row",
                      align: "center",
                      gap: 8,
                    }).children(
                      Text(h, {
                        variant: "heading",
                        as: "p",
                        truncate: true,
                      }).children(displayAddress),
                      copied &&
                        Text(h, {
                          variant: "caption",
                          tone: "success",
                          weight: "semibold",
                        }).children(t("wallet_modal.copied"))
                    ),
                    walletName !== undefined &&
                      Text(h, {
                        variant: "caption",
                        tone: "muted",
                        truncate: true,
                      }).children(walletName)
                  ),
                  IconButton(h, {
                    testId: "wallet-account-copy",
                    icon: copied ? "CheckIcon" : "CopyIcon",
                    label: t("wallet_modal.copy_address"),
                    onPress: AccountModalMessage.PressedCopy(),
                  })
                ),
                Divider(h),
                // The network the account is on, with its gas token balance
                // once known.
                Stack(h, {
                  direction: "row",
                  align: "center",
                  gap: 8,
                }).children(
                  chain === null
                    ? Icon(h, {
                        name: "WarningIcon",
                        size: "md",
                        tone: "warning",
                      })
                    : WalletIcon(h, {
                        key: `chain-${chain.id}`,
                        props: {
                          source: walletChainIcon(chain).iconUrl ?? undefined,
                          name: chain.name,
                          shape: "round",
                          size: "sm",
                        },
                      }),
                  Stack(h, { grow: true }).children(
                    Text(h, {
                      variant: "label",
                      tone: "muted",
                      truncate: true,
                    }).children(
                      chain === null
                        ? t("wallet_modal.unsupported_network.title")
                        : t("wallet_modal.connected_to", {
                            network: chain.name,
                          })
                    )
                  ),
                  balance !== undefined &&
                    Text(h, {
                      variant: "label",
                      weight: "semibold",
                      numeric: true,
                    }).children(
                      formatTokenAmountWithSymbol(balance, translator.language)
                    )
                )
              )
            ),
            model.switchFailed &&
              WalletAlert(h, t("wallet_modal.switch_account_error")),
            otherAccounts.length > 0 &&
              ListGroup(h, {
                density: "condensed",
                label: t("wallet_modal.other_accounts"),
                rows: otherAccounts.map((other) => ({
                  testId: `wallet-account-${other}`,
                  leading: TokenAvatar(h, {
                    key: other,
                    account: other,
                    size: "control",
                  }),
                  title: formatAddress(other),
                  onPress: AccountModalMessage.PressedAccount({
                    address: other,
                  }),
                })),
              }),
            VisuallyHidden(h, { role: "status" }).children(
              copied ? t("wallet_modal.copied") : ""
            ),
          ],
          // The actions share one row, each on its own line once their
          // labels no longer fit side by side.
          footer:
            actions.length > 0 &&
            Stack(h, { direction: "row", gap: 8, wrap: true }).children(
              ...actions
            ),
        },
      }),
      LeaveConfirmationDialog(h, {
        translator,
        open: model.held !== null,
        resumable: false,
        requestOpen: model.requestOpen,
        onLeave: AccountModalMessage.ConfirmedLeave(),
        onStay: AccountModalMessage.CancelledLeave(),
      })
    );
  },
});

export const AccountModal = Component.provide(
  AccountModalNoDeps,
  Layer.mergeAll(
    TrackAccountDialog.layer,
    CopyAddress.layer,
    SwitchAccount.layer,
    ConnectHostWallet.layer,
    DisconnectWallet.layer
  )
);
