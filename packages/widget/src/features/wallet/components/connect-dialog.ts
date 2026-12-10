import { Effect, Layer, Schema, Stream } from "effect";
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
  Box,
  ChipGroup,
  ListGroup,
  Modal,
  Notice,
  Spinner,
  Stack,
  VisuallyHidden,
} from "../../../ui/index.ts";
import { WidgetInstanceKey } from "../../widget-instance/index.ts";
import {
  type ConnectPickerEcosystem,
  type ConnectPickerRow,
  type ConnectPickerSection,
  type ConnectPickerState,
  connectionChainId,
  connectPickerEcosystems,
  connectPickerSections,
  connectPickerSessions,
} from "../model/connect-picker.ts";
import { WalletIcon } from "./wallet-icon.ts";

const ConnectorSchema = opaque(
  "Connector",
  (value: unknown): value is ConnectorWithWalletDetails =>
    typeof value === "object" && value !== null && "uid" in value
);

const PickerSchema = opaque(
  "ConnectPickerState",
  (value: unknown): value is ConnectPickerState<ConnectPickerEcosystem> =>
    typeof value === "object" &&
    value !== null &&
    "open" in value &&
    "rows" in value
);

/** The latest connection attempt from the picker; see `WalletService`. */
const ConnectionAttempt = Schema.Literals([
  "Idle",
  "Pending",
  "Failed",
  "WalletNotAvailable",
]);

export const ConnectDialogMessage = UiSchema.TaggedEnum({
  ChangedOpen: { open: Schema.Boolean },
  ChangedPicker: { picker: PickerSchema },
  ChangedAttempt: { attempt: ConnectionAttempt },
  RequestedClose: {},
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
      (wallet) =>
        ({ connector, initialChain }) =>
          Effect.gen(function* () {
            const chainId = yield* connectionChainId({
              connector,
              enabledChains: wallet.wagmiConfig.chains,
              initialChain,
            });
            yield* wallet.connect({
              ...(chainId === undefined ? {} : { chainId }),
              connector,
            });
          })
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
 * shows, such as AppKit's.
 */
const ConnectDialogNoDeps = Html.component({
  name: "ConnectDialog",
  model: Schema.Struct({
    open: Schema.Boolean,
    /** The ecosystem the chips narrowed the list to; every one when null. */
    ecosystemId: Schema.NullOr(Schema.String),
    picker: PickerSchema,
    attempt: ConnectionAttempt,
  }),
  message: ConnectDialogMessage,
  reads: { instance: WidgetInstanceKey },
}).make({
  init: () => ({
    open: false,
    ecosystemId: null,
    picker: closedPicker,
    attempt: "Idle" as const,
  }),
  update: {
    // Each open starts on every ecosystem; a closing picker keeps its
    // filter, so it animates away showing what it showed.
    ChangedOpen: ($, { open }) =>
      open && !$.model.open
        ? $.evolve({ open, ecosystemId: null })
        : $.evolve({ open }),
    ChangedPicker: ($, { picker }) => $.evolve({ picker }),
    ChangedAttempt: ($, { attempt }) => $.evolve({ attempt }),
    RequestedClose: ($) => $.run(CloseConnectDialog.make()),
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
    const alert = (text: string) =>
      Box(h)
        .attr("role", "alert")
        .children(Notice(h, { tone: "danger", body: text }));

    return Modal(h, {
      props: {
        open: model.open,
        title: t("wallet_modal.connect_wallet"),
        closeLabel: t("wallet_modal.close"),
        testId: "wallet-connect-dialog",
        bodyTestId: "wallet-connect-list",
      },
      onEmit: {
        RequestedClose: () => ConnectDialogMessage.RequestedClose(),
        PressedBack: () => undefined,
      },
      slots: {
        titleStatus: model.attempt === "Pending" && Spinner(h, { size: "sm" }),
        body: Stack(h, { gap: 16 }).children(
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
            alert(t("wallet_modal.connection_error")),
          model.attempt === "WalletNotAvailable" &&
            alert(t("wallet_modal.wallet_not_available")),
          walletSections(h, translator, sections)
        ),
      },
    });
  },
});

type H = Html.H<ConnectDialogMessage>;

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
  Layer.mergeAll(CloseConnectDialog.layer, ConnectWallet.layer)
);
