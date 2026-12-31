import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getExtendedYieldType } from "../../../domain/earn/yield.ts";
import { amountSeparators } from "../../../shared/lib/amount-value.ts";
import {
  formatNumber,
  formatTokenAmount,
  formatUsd,
} from "../../../shared/lib/number-format.ts";
import {
  AmountPanel,
  Button,
  Card,
  Notice,
  PickerTrigger,
  SelectSheet,
  Stack,
  Text,
} from "../../../ui/index.ts";
import { tokenLogo } from "../../widget-instance/index.ts";
import { PageCtaButton, type PageCta } from "../../widget-shell/views.ts";
import { blockerLabel, exitNetworkFeeNotes } from "../../yield-entry/index.ts";
import {
  formatNextBatchTiming,
  getNextBatchCopyOptions,
} from "../../yield-presentation/index.ts";
import { getYieldMetaInfo } from "../../yield-summary/index.ts";
import {
  buildExitReceiveTokensByAddress,
  equalExitReceiveTokenAddresses,
  projectExitReceiveTokenOption,
  resolveExitReceiveTokenAccessory,
  resolveExitReceiveTokenNote,
} from "../model/exit-receive-token.ts";
import {
  PositionActionsMessage as Msg,
  type H,
  reviewIntent,
} from "./position-action-message.ts";
import {
  positionImpact,
  type AmountView,
  positionKyc,
} from "./position-amount.ts";
import type { PositionActionFacts } from "./position-details-source.ts";
import type { ExitControls, exitOf } from "./position-exit-state.ts";
import { positionTokenPicker } from "./position-token-picker.ts";

type Exit = ReturnType<typeof exitOf>;
export type ExitFee = Parameters<typeof exitNetworkFeeNotes>[0]["result"];
type ExitView = AmountView &
  Readonly<{
    exit: Exit;
    position: Pick<PositionActionFacts, "revealState" | "prices" | "providers">;
    connected: boolean;
    fee: ExitFee;
    revealing: boolean;
    revealFailed: boolean;
    controls: typeof ExitControls.Type;
  }>;

/** The token an exit pays out in, chosen when the yield offers several. */
const receiveTokenView = (
  h: H,
  input: ExitView,
  exit: NonNullable<Exit>,
  integration: EarnYieldWithProvider
) => {
  const { translator, configuration } = input;
  const { t } = translator;
  const tokensByAddress = buildExitReceiveTokensByAddress(integration);
  const selection = exit.receiveTokenSelection;
  const accessory = resolveExitReceiveTokenAccessory({
    positionToken: exit.token,
    selection,
    tokensByAddress,
  });
  const { name: _, ...logo } = tokenLogo(configuration, accessory.token);
  const testId = "position-details-exit-receive-token";
  if (!selection || accessory._tag === "Static") {
    return PickerTrigger(h, {
      label: accessory.token.symbol,
      logo,
      readOnly: true,
      testId,
    });
  }
  const options = selection.options.map((option) =>
    projectExitReceiveTokenOption({
      option,
      positionToken: exit.token,
      tokensByAddress,
    })
  );
  const search = input.controls.receiveTokenSearch.trim().toLowerCase();
  const filtered = search
    ? options.filter(
        (option) =>
          option.symbol.toLowerCase().includes(search) ||
          option.address.toLowerCase().includes(search) ||
          option.formattedAddress.toLowerCase().includes(search)
      )
    : options;
  const selected = options.find((option) =>
    equalExitReceiveTokenAddresses(option.address, selection.selected.address)
  );
  return Stack(h).children(
    PickerTrigger(h, {
      label: accessory.token.symbol,
      logo,
      testId,
      pickerKey: "receive-token-sheet",
      onPress: Msg.OpenedReceiveTokens(),
    }),
    SelectSheet(h, {
      key: "receive-token-sheet",
      title: t("position_details.receive_token.select_title"),
      closeLabel: t("shared.close"),
      listLabel: t("position_details.receive_token.select_title"),
      open: input.controls.receiveTokensOpen,
      onClose: Msg.ClosedReceiveTokens(),
      search: {
        value: input.controls.receiveTokenSearch,
        onChange: (value) => Msg.SearchedReceiveTokens({ value }),
        label: t("shared.search"),
        placeholder: t("shared.search_tokens"),
        clearLabel: t("shared.clear_search"),
      },
      options: filtered.map((option) => ({
        id: option.address,
        title: option.symbol,
        subtitle: option.formattedAddress,
        logo: tokenLogo(configuration, option.token),
      })),
      selectedId: selected?.address,
      onSelect: (id) => {
        const option = options.find((candidate) => candidate.address === id);
        return option === undefined
          ? Msg.ClosedReceiveTokens()
          : Msg.SelectedReceiveToken({ address: option.address });
      },
      testIds: {
        container: "select-modal__container",
        title: "select-modal__title",
        search: "select-modal__search-input",
      },
    })
  );
};

/** What the exit pays out in, and when it is withdrawn. */
const exitNotesView = (
  h: H,
  input: ExitView,
  exit: NonNullable<Exit>,
  integration: EarnYieldWithProvider
) => {
  const { t } = input.translator;
  const selection = exit.receiveTokenSelection;
  const receiveNote = (() => {
    if (!selection) return null;
    if (selection.confidentialExit) {
      const nextBatch =
        selection.confidentialExit === "batched"
          ? formatNextBatchTiming({
              now: input.position.now,
              side: "redemption",
              t,
              yieldDto: integration,
            })
          : null;
      return t(
        `position_details.receive_token.confidential_${selection.confidentialExit}` as const,
        {
          ...getNextBatchCopyOptions(nextBatch),
          symbol: selection.selected.symbol,
        }
      );
    }
    const note = resolveExitReceiveTokenNote({
      positionToken: exit.token,
      selected: selection.selected,
    });
    if (!note) return null;
    return note.formattedAddress
      ? t("position_details.receive_token.note_with_address", {
          symbol: note.symbol,
          address: note.formattedAddress,
        })
      : t("position_details.receive_token.note", { symbol: note.symbol });
  })();
  const { providers } = input.position;
  const meta = getYieldMetaInfo({
    now: input.position.now,
    t,
    token: exit.token,
    validators: providers ?? [],
    yieldDto: integration,
  });
  // The mode note already states confidential timing.
  const withdrawal = selection?.confidentialExit ? null : meta.withdrawal;
  return Stack(h, { gap: 8 }).children(
    receiveNote !== null &&
      Stack(h)
        .attr("data-testid", "position-details-exit-receive-token-note")
        .children(
          Text(h, {
            variant: "caption",
            tone: "muted",
            icon: "InfoIcon",
          }).children(receiveNote)
        ),
    withdrawal &&
      Text(h, { variant: "caption", tone: "muted", icon: "InfoIcon" }).children(
        withdrawal
      )
  );
};

/** The exit's form: its amount, what it pays out in, notes and its action. */
export const exitView = (h: H, input: ExitView) => {
  const { integration, translator, configuration, exit, position } = input;
  const { t, language: locale } = translator;
  const { revealState, rate } = position;
  // Withdrawing encrypts an amount, so reveal first.
  if (revealState === "hidden") {
    return Card(h, { variant: "outline", padding: 16 }).children(
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 12,
      }).children(
        Stack(h, { gap: 4 }).children(
          Text(h).children(t("shared.confidential.decrypt_to_withdraw")),
          input.revealFailed &&
            Text(h, { tone: "danger" })
              .attr("role", "alert")
              .children(t("shared.confidential.reveal_failed"))
        ),
        Button(h, {
          size: "sm",
          loading: input.revealing,
          label: t("shared.confidential.decrypt"),
          onPress: Msg.PressedReveal(),
        })
      )
    );
  }
  if (exit === null) return null;
  if (exit.blocker === "Unavailable") {
    return Notice(h, {
      tone: "warning",
      title: t("position_details.exit_unavailable_title"),
      body: t("position_details.exit_unavailable_body"),
      actions: [
        Button(h, {
          size: "sm",
          label: t("shared.retry"),
          onPress: Msg.PressedRetryPosition(),
        }),
      ],
    });
  }
  const { blocker, source, sources } = exit;
  const label = t(
    `position_details.unstake_label.${getExtendedYieldType(integration)}` as const
  );
  const symbol = exit.token.symbol;
  const { name: _, ...exitLogo } = tokenLogo(configuration, exit.token);
  const cta: PageCta<Msg> = {
    disabled: exit.disabled,
    loading: false,
    label: (() => {
      if (!exit.disabled || blocker === null) return label;
      return blocker === "AwaitingBalance"
        ? t("position_details.awaiting_balance")
        : blockerLabel(blocker, symbol, t);
    })(),
    onIntent: exit.submission._tag === "Start" ? reviewIntent : undefined,
    onPress: Msg.PressedExit(),
  };
  // A confidential exit is typed in its Exit Unit, Shares, and an exit of one
  // of several staked tokens in that token, so they choose their Exit Receive
  // Token apart from the amount.
  const confidentialExit = !!exit.receiveTokenSelection?.confidentialExit;
  const receiveApart =
    confidentialExit ||
    (exit.source !== null && exit.receiveTokenSelection !== null);
  const amountToken = () => {
    if (confidentialExit) {
      return PickerTrigger(h, {
        label: symbol,
        logo: exitLogo,
        readOnly: true,
      });
    }
    return source === null
      ? receiveTokenView(h, input, exit, integration)
      : positionTokenPicker(h, {
          key: "exit-source-sheet",
          configuration,
          translator,
          options: sources.map(({ amount, exitSource, token }) => ({
            id: exitSource,
            token,
            amount,
          })),
          selected: { id: source.exitSource, token: source.token },
          open: input.controls.exitSourcesOpen,
          onOpen: Msg.OpenedExitSources(),
          onClose: Msg.ClosedExitSources(),
          onSelect: (id) => {
            const chosen = sources.find(({ exitSource }) => exitSource === id);
            return chosen === undefined
              ? Msg.ClosedExitSources()
              : Msg.SelectedExitSource({ exitSource: chosen.exitSource });
          },
          testId: "position-details-exit-source",
        });
  };
  const limitError = (() => {
    if (!exit.limitError) return null;
    if (exit.maximum && exit.amount.isGreaterThan(exit.maximum)) {
      return t("position_details.amount_above_maximum", {
        amount: formatNumber(exit.maximum, locale),
        symbol,
      });
    }
    return exit.minimum
      ? t("details.amount_error.below_minimum", {
          amount: formatNumber(exit.minimum, locale),
          symbol,
        })
      : null;
  })();
  const error = exit.greaterThanAvailable
    ? t("shared.insufficient_balance")
    : limitError;
  const valued = exit.amountValueToken ?? {
    amount: exit.amount,
    token: exit.token,
  };
  const fiatValue = (() => {
    // A staked token's value reads in USD, as other exits' do, when priced.
    if (exit.amountValueToken && !(exit.source && exit.amountUsd)) {
      const { amount, token } = exit.amountValueToken;
      return t("position_details.underlying_amount", {
        amount: formatTokenAmount(amount, locale, "down"),
        symbol: token.symbol,
      });
    }
    return exit.amountUsd ? formatUsd(exit.amountUsd, locale) : "";
  })();
  return [
    positionKyc.Notice(h, input.notice),
    exit.canExit &&
      AmountPanel(h, {
        key: "exit-amount",
        shrink: !configuration.disableResizingInputFontSize,
        label: t("shared.amount"),
        value: exit.amountValue,
        onChange: (value) => Msg.ChangedExitAmount({ value }),
        separators: amountSeparators(locale),
        pasteError: t("shared.amount_paste_error"),
        disabled: !exit.canChangeAmount,
        invalid: exit.amountError,
        token: amountToken(),
        fiatValue,
        balance: {
          short: t("position_details.available", {
            amount: formatTokenAmount(exit.balance.amount, locale, "down"),
            symbol,
          }),
          full: {
            text: t("position_details.available", {
              amount: formatNumber(exit.balance.amount, locale),
              symbol,
            }),
            expanded: input.controls.exitBalanceExpanded,
            onToggle: Msg.ToggledExitBalancePrecision(),
          },
        },
        minimum:
          exit.minimum === null
            ? undefined
            : {
                text: `${t("shared.min")} ${formatNumber(exit.minimum, locale)} ${symbol}`,
              },
        limits:
          exit.maximum === null
            ? undefined
            : `${t("shared.max")} ${formatNumber(exit.maximum, locale)} ${symbol}`,
        error: error ?? undefined,
        max: exit.canChangeAmount
          ? {
              label: t("shared.max"),
              onPress: Msg.PressedExitMax(),
              disabled: !exit.canFillMax,
            }
          : undefined,
        notes: exitNetworkFeeNotes(
          {
            connected: input.connected,
            hidden: configuration.hideGasFee,
            prices: position.prices,
            result: input.fee,
          },
          translator
        ),
      }),
    receiveApart &&
      Stack(h, {
        direction: "row",
        align: "center",
        justify: "between",
        gap: 12,
      })
        .attr("data-testid", "position-details-exit-receive-row")
        .children(
          Text(h, { tone: "muted" }).children(
            t("position_details.receive_token.label")
          ),
          receiveTokenView(h, input, exit, integration)
        ),
    exit.canExit &&
      positionImpact(h, input, {
        action: { kind: "exit", campaign: position.campaign !== null, rate },
        amount: exit.disabled ? null : valued.amount,
        token: valued.token,
        yieldDto: integration,
      }),
    exitNotesView(h, input, exit, integration),
    PageCtaButton(h, { cta }),
  ];
};
