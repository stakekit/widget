import { Effect, Layer, Schema, Stream, Predicate } from "effect";
import { Command, Component, Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { isMobileWalletEnvironment } from "../../../services/wallet/browser-environment.ts";
import type { ConnectorWithWalletDetails } from "../../../services/wallet/wallet-descriptors.ts";
import { WalletModal } from "../../../services/wallet/wallet-modal.ts";
import { WalletService } from "../../../services/wallet/wallet-service.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import {
  Badge,
  Card,
  ChipGroup,
  CopyButton,
  ListGroup,
  Modal,
  Notice,
  Spinner,
  Stack,
  Text,
  VisuallyHidden,
} from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  connectDialogId,
  type ConnectPickerEcosystem,
  type ConnectPickerRow,
  type ConnectPickerSection,
  type ConnectPickerState,
  connectPickerEcosystems,
  connectPickerSections,
  connectPickerSessions,
} from "../model/connect-picker.ts";
import { pairingLinkSubscription } from "./pairing-link.ts";
import { WalletAlert } from "./wallet-alert.ts";
import { WalletIcon } from "./wallet-icon.ts";

const ConnectorSchema = opaque(
  "Connector",
  (value: unknown): value is ConnectorWithWalletDetails =>
    Predicate.isObjectOrArray(value) && "uid" in value
);

const PickerSchema = opaque(
  "ConnectPickerState",
  (value: unknown): value is ConnectPickerState<ConnectPickerEcosystem> =>
    Predicate.isObjectOrArray(value) && "open" in value && "rows" in value
);

/** The latest connection attempt from the picker; see `WalletService`. */
const ConnectionAttempt = Schema.Literals([
  "Idle",
  "Pending",
  "Failed",
  "WalletNotAvailable",
  "TestnetWallet",
]);

export const ConnectDialogMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedPicker: { picker: PickerSchema },
  ChangedAttempt: { attempt: ConnectionAttempt },
  ChangedPairingLink: { link: Schema.NullOr(Schema.String) },
  RequestedClose: {},
  PressedBack: {},
  ChangedEcosystems: { ids: Schema.Array(Schema.String) },
  PressedWallet: { id: Schema.String },
});

type ConnectDialogMessage = typeof ConnectDialogMessage.Type;

/** Closes the picker; its connection attempt ends with it. */
export class CloseConnectDialog extends Command.Service<CloseConnectDialog>()(
  "@stakekit/widget/features/wallet/CloseConnectDialog"
) {
  static readonly layer = this.toLayer(
    Effect.map(WalletModal, (modal) => () => modal.connectOpen.set(false))
  );
}

/** Opens the picker anew; the connection attempt under way ends. */
export class ReopenConnectDialog extends Command.Service<ReopenConnectDialog>()(
  "@stakekit/widget/features/wallet/ReopenConnectDialog"
) {
  static readonly layer = this.toLayer(
    Effect.map(WalletModal, (modal) => () => modal.openConnect)
  );
}

/**
 * Connects the wallet chosen in the picker, on the host's initial chain
 * when the wallet supports it. The wallet service decides whether a
 * repeated choice starts another connection, and closes the picker once
 * one succeeds.
 */
export class ConnectWallet extends Command.Service<ConnectWallet>()(
  "@stakekit/widget/features/wallet/ConnectWallet",
  {
    args: {
      connector: ConnectorSchema,
      initialChain: Schema.UndefinedOr(Schema.Number),
    },
  }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      WalletService,
      (wallet) => (request) =>
        // Only a broken Wallet Runtime fails it, which the page shows as such.
        wallet.connect(request).pipe(Effect.ignore({ log: true }))
    )
  );
}

const closedPicker: ConnectPickerState<ConnectPickerEcosystem> = {
  open: false,
  rows: [],
};

/** The ecosystem filter's chip that lists every ecosystem's wallets. */
const allEcosystems = "all";

// Catalogue group names owned by the widget; host policy group names render as given.
const groupNameKeys: Readonly<
  Partial<Record<string, `wallet_modal.groups.${"other" | "primary"}`>>
> = {
  Other: "wallet_modal.groups.other",
  Primary: "wallet_modal.groups.primary",
};

/**
 * The wallet picker (spec §6). It opens onto the wallets, those the user
 * has first; with wallets of several ecosystems, a row of chips narrows the
 * list to one ecosystem. The wallet modal service opens it; each open asks
 * the wallet service to detect injected wallets again, and its rows update
 * in place as results settle. It steps aside while a wallet SDK's own modal
 * shows, such as AppKit's. Where AppKit cannot show a WalletConnect pairing,
 * the picker shows its link to copy in place of the wallets, until the
 * attempt ends. It opens for that alone when the pairing started elsewhere,
 * such as from a network switch, and closing it ends the attempt, as closing
 * AppKit does.
 */
const ConnectDialogNoDeps = Html.component({
  name: "ConnectDialog",
  model: Schema.Struct({
    open: Schema.Boolean,
    /** The ecosystem the chips narrowed the list to; every one when null. */
    ecosystemId: Schema.NullOr(Schema.String),
    picker: PickerSchema,
    attempt: ConnectionAttempt,
    /** A pairing link waits to be copied into a wallet. */
    pairing: Schema.Boolean,
    /** The link shown in place of the wallets, also as the dialog closes. */
    pairingLink: Schema.NullOr(Schema.String),
  }),
  message: ConnectDialogMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({
    open: false,
    ecosystemId: null,
    picker: closedPicker,
    attempt: "Idle" as const,
    pairing: false,
    pairingLink: null,
  }),
  update: {
    // Each open starts on every ecosystem; a closing picker keeps its
    // filter or its pairing link, so it animates away showing what it showed.
    ChangedOpen: ($, { open }) =>
      open && !$.model.open
        ? $.evolve({
            open,
            ecosystemId: null,
            pairingLink: $.model.pairing ? $.model.pairingLink : null,
          })
        : $.evolve({ open }),
    ChangedPicker: ($, { picker }) => $.evolve({ picker }),
    ChangedAttempt: ($, { attempt }) => $.evolve({ attempt }),
    ChangedPairingLink: ($, { link }) =>
      link === null && !$.model.open
        ? $.evolve({ pairing: false })
        : $.evolve({ pairing: link !== null, pairingLink: link }),
    RequestedClose: ($) => $.run(CloseConnectDialog.make()),
    PressedBack: ($) => $.run(ReopenConnectDialog.make()),
    ChangedEcosystems: ($, { ids }) => {
      const filter = $.model.ecosystemId ?? allEcosystems;
      const chosen = ids.find((id) => id !== filter) ?? filter;
      return $.evolve({
        ecosystemId: chosen === allEcosystems ? null : chosen,
      });
    },
    PressedWallet: ($, { id }) => {
      const wallet = $.model.picker.rows
        .flatMap((ecosystem) => ecosystem.groups)
        .flatMap((group) => group.wallets)
        .find((candidate) => candidate.id === id);
      if (wallet?.action._tag !== "Connect") return $.model;
      return $.run(
        ConnectWallet.make({
          connector: wallet.connector,
          initialChain: $.reads.instance.configuration.initialChain,
        })
      );
    },
  },
  subscriptions: () => [
    Subscription.make(
      "open",
      Stream.unwrap(
        WalletModal.useSync((modal) => modal.connectOpen.changes)
      ).pipe(Stream.map((open) => ConnectDialogMessage.ChangedOpen({ open })))
    ),
    Subscription.make(
      "picker",
      Stream.unwrap(
        Effect.gen(function* () {
          const modal = yield* WalletModal;
          const wallet = yield* WalletService;
          return connectPickerSessions(
            modal.connectOpen.changes,
            connectPickerEcosystems({
              availability: wallet.availability,
              connectors: wallet.connectors,
              isMobile: isMobileWalletEnvironment(),
            }).pipe(Stream.onStart(wallet.detectAvailability))
          );
        })
      ).pipe(
        // A broken Wallet Runtime invariant is a widget failure, as today.
        Stream.orDie,
        Stream.map((picker) => ConnectDialogMessage.ChangedPicker({ picker }))
      )
    ),
    Subscription.make(
      "attempt",
      Stream.unwrap(
        WalletService.useSync((wallet) => wallet.connectionAttempts)
      ).pipe(
        Stream.map(({ _tag }) =>
          ConnectDialogMessage.ChangedAttempt({ attempt: _tag })
        )
      )
    ),
    pairingLinkSubscription((link) =>
      ConnectDialogMessage.ChangedPairingLink({ link })
    ),
  ],
  view: (h, model) => {
    const { translator } = h.reads.instance;
    const { t } = translator;
    // An open dialog shows no rows until its session starts, so it never
    // shows the last session's; a closing one keeps the rows it showed.
    const ecosystems =
      model.open && !model.picker.open ? [] : model.picker.rows;
    const sections = connectPickerSections(
      ecosystems,
      model.ecosystemId ?? undefined
    );
    const filter =
      ecosystems.find(({ chainGroup }) => chainGroup.id === model.ecosystemId)
        ?.chainGroup.id ?? allEcosystems;
    return Modal(h, {
      props: {
        id: connectDialogId,
        open: model.open || model.pairing,
        title: t("wallet_modal.connect_wallet"),
        closeLabel: t("wallet_modal.close"),
        testId: "wallet-connect-dialog",
        bodyTestId: "wallet-connect-list",
        // Only the picker has wallets to go back to.
        back:
          model.pairingLink === null || !model.open
            ? undefined
            : { label: t("shared.back"), testId: "wallet-connect-back" },
      },
      onEmit: {
        RequestedClose: () => ConnectDialogMessage.RequestedClose(),
        PressedBack: () => ConnectDialogMessage.PressedBack(),
      },
      slots: {
        titleStatus: model.attempt === "Pending" && Spinner(h, { size: "sm" }),
        body:
          model.pairingLink === null
            ? Stack(h, { gap: 16 }).children(
                ecosystems.length > 1 &&
                  ChipGroup(h, {
                    label: t("wallet_modal.ecosystems"),
                    options: [
                      {
                        value: allEcosystems,
                        label: t("wallet_modal.all_ecosystems"),
                      },
                      ...ecosystems.map(({ chainGroup }) => ({
                        value: chainGroup.id,
                        label: chainGroup.title,
                      })),
                    ],
                    value: [filter],
                    onChange: (ids) =>
                      ConnectDialogMessage.ChangedEcosystems({ ids }),
                  }),
                model.attempt === "Failed" &&
                  WalletAlert(h, t("wallet_modal.connection_error")),
                model.attempt === "WalletNotAvailable" &&
                  WalletAlert(h, t("wallet_modal.wallet_not_available")),
                model.attempt === "TestnetWallet" &&
                  WalletAlert(h, t("wallet_modal.testnet_wallet")),
                walletSections(h, translator, sections)
              )
            : pairingBody(h, translator, model.pairingLink),
      },
    });
  },
});

type H = Html.H<ConnectDialogMessage>;

/** The WalletConnect pairing link, to copy into a wallet. */
const pairingBody = (h: H, { t }: Translator, link: string) =>
  Stack(h, { gap: 16 }).children(
    Notice(h, {
      tone: "neutral",
      role: "status",
      body: t("wallet_modal.pairing_link"),
    }),
    Card(h, { variant: "outline", padding: 12 }).children(
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        Stack(h, { grow: true }).children(
          Text(h, { tone: "muted", truncate: true })
            .attr("data-testid", "wallet-connect-pairing-link")
            .children(link)
        ),
        CopyButton(h, {
          key: "copy-pairing-link",
          props: {
            value: link,
            label: t("wallet_modal.copy_link"),
            copiedLabel: t("wallet_modal.copied"),
            size: "sm",
          },
        })
      )
    )
  );

const sectionTitle = (
  { t }: Translator,
  { label }: ConnectPickerSection
): string => {
  if (label._tag === "Installed") return t("wallet_modal.groups.installed");
  if (label._tag === "Ecosystem") return label.title;
  const key = groupNameKeys[label.name];
  return key ? t(key) : label.name;
};

/** One wallet's row: connect, install, or still checking for it. */
const walletRow = (
  h: H,
  { t }: Translator,
  { ecosystem, wallet }: ConnectPickerRow
) => {
  const common = {
    testId: `connect-wallet-${wallet.id}`,
    leading: WalletIcon(h, {
      key: wallet.id,
      props: {
        source: wallet.iconUrl,
        name: wallet.title,
        shape: "square",
        size: "control",
      },
    }),
    title: wallet.title,
    subtitle: ecosystem,
  };
  switch (wallet.action._tag) {
    case "Install":
      return {
        ...common,
        trailing: Badge(h, {
          tone: "accent",
          label: t("wallet_modal.install"),
        }),
        link: { href: wallet.action.url, newTab: true },
      };
    case "Checking":
      return {
        ...common,
        badges: [VisuallyHidden(h).children(t("wallet_modal.checking"))],
        busy: true,
      };
    case "Connect":
      return {
        ...common,
        onPress: ConnectDialogMessage.PressedWallet({ id: wallet.id }),
      };
  }
};

const walletSections = (
  h: H,
  translator: Translator,
  sections: ReadonlyArray<ConnectPickerSection>
) => {
  const rows = (section: ConnectPickerSection | undefined) =>
    (section?.rows ?? []).map((row) => walletRow(h, translator, row));
  if (sections.length === 1) {
    return ListGroup(h, { density: "condensed", rows: rows(sections[0]) });
  }
  return Stack(h, { gap: 16 }).children(
    ...sections.map((section) =>
      ListGroup(h, {
        label: sectionTitle(translator, section),
        density: "condensed",
        rows: rows(section),
      }).key(section.id)
    )
  );
};

export const ConnectDialog = Component.provide(
  ConnectDialogNoDeps,
  Layer.mergeAll(
    CloseConnectDialog.layer,
    ReopenConnectDialog.layer,
    ConnectWallet.layer
  )
);
