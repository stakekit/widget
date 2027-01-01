/**
 * A position's actions, under its summary (spec §5): first a card for each
 * balance offering Pending Actions, such as rewards to claim, the one the
 * page leads with first; then, under a heading that sets them apart, the
 * amount actions, exiting and entering further, as tabs with the exit
 * selected first, the selected one's form in their panel; with one action,
 * its form alone. An action needing validators opens their selection over
 * the page, as a deep link does (the route's `selectValidator`). Each action
 * hands its Review the intake it built, in Review's search: the page only
 * navigates; the flow previews and runs it.
 */
import { Predicate, Schema } from "effect";
import { Command, Component, Route, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { YieldPendingActionType } from "../../../domain/earn/action-models.ts";
import {
  getExtendedYieldType,
  isYieldValidatorSelectionRequired,
} from "../../../domain/earn/yield.ts";
import { YieldId } from "../../../domain/identity/identifiers.ts";
import { BalanceDataKey } from "../../../domain/portfolio/positions.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { Stack, Tabs, Text } from "../../../ui/index.ts";
import type { KycStatusResult } from "../../kyc/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import {
  positionValidatorPicker,
  RetryValidatorReads,
} from "../../validator-selection/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { PageIntentKey } from "../../widget-shell/index.ts";
import { EntryAmountPanel } from "../../yield-entry/views.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import {
  type PositionDetailsAmountAction,
  resolvePositionDetailsAmountActions,
} from "../model/hub.ts";
import {
  pendingActionDecision,
  deepLinkedValidatorSelection,
  enterPendingActionAmount,
  type PositionPendingAction,
  stakedValidators,
  toggleValidator,
  ValidatorSelection,
} from "../model/pending-actions.ts";
import { PositionForms } from "../model/position-draft.ts";
import {
  exitReviewIntake,
  manageReviewIntake,
} from "../model/review-intakes.ts";
import { PositionActionsSkeleton } from "./overview.ts";
import {
  PositionActionsMessage as Msg,
  type H,
} from "./position-action-message.ts";
import {
  positionKyc,
  connectedWallet,
  type AmountView,
} from "./position-amount.ts";
import {
  chosenValidatorQueries,
  type ChosenValidatorQueries,
  chosenValidatorRecords,
} from "./position-chosen-validators.ts";
import {
  walletScope,
  type PositionActionFacts,
} from "./position-details-source.ts";
import {
  ChangedPositionDraft,
  PositionDraftKey,
} from "./position-draft-key.ts";
import { enterView } from "./position-enter-action.ts";
import {
  EnterControls,
  initialEnter,
  enterOf,
  enterQueries,
  enterSupport,
  RetryTokenBalances,
  selectEnterToken,
  type EntryQueries,
} from "./position-enter-state.ts";
import { exitView, type ExitFee } from "./position-exit-action.ts";
import {
  ExitControls,
  initialExit,
  closedReceiveTokens,
  exitOf,
  exitQueries,
} from "./position-exit-state.ts";
import {
  pendingActionsView,
  validatorSelectionView,
} from "./position-pending-actions.ts";
import {
  PendingControls,
  initialPending,
  offersFor,
  restoreSelection,
} from "./position-pending-state.ts";

/** Where the actions go: the Review of the flow each one starts. */
const PositionActionRoute = Route.union({
  PositionStakeReview: yieldRoutes.PositionStakeReview,
  PositionExitReview: yieldRoutes.PositionExitReview,
  PositionManageReview: yieldRoutes.PositionManageReview,
});

const PositionActionsEvents = UiSchema.TaggedEnum({
  /** A confidential position's balances are to be revealed to exit. */
  PressedReveal: {},
  /** The position and its Yield are to be loaded again. */
  PressedRetry: {},
});

const PositionActionsModel = Schema.Struct({
  ...PositionForms.fields,
  ...ExitControls.fields,
  ...EnterControls.fields,
  ...PendingControls.fields,
});
type PositionActionsModel = typeof PositionActionsModel.Type;

const PositionActionsProps = Schema.Struct({
  integrationId: YieldId,
  balanceId: BalanceDataKey,
  /** In a split pane, only the selected amount form transitions. */
  transitionTabs: Schema.Boolean,
  draft: Schema.optional(PositionForms),
  position: opaque(
    "PositionActionFacts",
    (value: unknown): value is PositionActionFacts =>
      Predicate.isObjectOrArray(value) &&
      "balancesByType" in value &&
      "entryReads" in value
  ),
  /** A deep-linked pending action whose validators are to be chosen. */
  selectValidator: Schema.NullOr(YieldPendingActionType),
  /** The page reveals the position's confidential balances. */
  revealing: Schema.Boolean,
  revealFailed: Schema.Boolean,
});

type Props = typeof PositionActionsProps.Type;

type Current = Readonly<{
  props: Props;
  model: PositionActionsModel;
  reads: Readonly<{ wallet: WalletShare; instance: WidgetInstanceShare }>;
  queries: EntryQueries &
    ChosenValidatorQueries &
    Readonly<{ kycStatus?: KycStatusResult; exitFee?: ExitFee }>;
}>;

const offersOf = ({ props, model, reads }: Current) =>
  offersFor(props.position, model.pendingAmounts, reads.wallet);

/** Whether the wallet can't sign something the position would offer. */
const isLimitedByWallet = (
  { position }: Props,
  wallet: WalletShare
): boolean => {
  const { balances, integration } = position;
  if (integration === null) return false;
  const support = yieldActionSupport(wallet.connection);
  return (
    enterSupport(position, wallet) === "WalletUnsupported" ||
    (integration.status.exit &&
      !support.exit(integration) &&
      balances.some(({ type }) => type === "active")) ||
    balances.some(({ pendingActions }) =>
      pendingActions.some(
        ({ type }) => !support.pendingAction(integration, type)
      )
    )
  );
};

/** The selection showing: the user's, else a deep-linked one. */
const selectionOf = (
  current: Current,
  offers?: ReadonlyArray<PositionPendingAction>
): ValidatorSelection | null => {
  if (current.model.explicit) return current.model.selection;
  const type = current.props.selectValidator;
  return type === null
    ? null
    : deepLinkedValidatorSelection(offers ?? offersOf(current), type);
};

/** The Exit Source the exit form shows, which an amount entered is in. */
const shownExitSource = (current: Current) =>
  exitOf(current)?.source?.exitSource ?? null;

/** The open selection, with the Yield it chooses validators of. */
const choosingOf = (current: Current) => {
  const { integration } = current.props.position;
  if (!integration || !isYieldValidatorSelectionRequired(integration)) {
    return null;
  }
  const offers = offersOf(current);
  const selection = selectionOf(current, offers);
  return (
    selection && {
      integration,
      selection,
      staked: stakedValidators(offers, selection),
    }
  );
};

const picker = positionValidatorPicker(
  (current: Current) => {
    const choosing = choosingOf(current);
    return (
      choosing && {
        yieldDto: choosing.integration,
        validatorsConfig: current.reads.instance.configuration.validatorsConfig,
        excluded: choosing.selection.excluded,
        // Read only to list them: the lookup's own args wait on the lists.
        get kept() {
          return [
            ...choosing.staked,
            ...chosenValidatorRecords(current.queries, choosing),
          ];
        },
      }
    );
  },
  ({ model }) => ({
    search: model.validatorSearch,
    viewMore: model.validatorsViewMore,
  }),
  () => Msg.SettledValidators()
);

const positionActions = Html.component({
  name: "PositionActions",
  props: PositionActionsProps,
  model: PositionActionsModel,
  message: Msg,
  events: PositionActionsEvents,
  reads: {
    wallet: WalletKey,
    instance: {
      provider: WidgetInstanceKey,
      onChange: () => Msg.SettledValidators(),
    },
  },
  queries: {
    ...positionKyc.queries,
    ...exitQueries,
    ...enterQueries,
    ...picker.queries,
    ...chosenValidatorQueries(choosingOf),
  },
});

/** Leaves for a flow's Review with the intake it starts from. */
const pushReview = (route: typeof PositionActionRoute.Type) =>
  Router.push(PositionActionRoute, route).pipe(Command.asNoop);

const positionParams = (props: Props) => ({
  integrationId: props.integrationId,
  balanceId: props.balanceId,
});

const initialModel = (props: Props): PositionActionsModel => ({
  chosen: null,
  ...initialExit,
  ...initialEnter,
  ...initialPending,
  ...props.draft,
  explicit: props.draft !== undefined,
});

const positionActionsInit = ($: { readonly props: Props }) =>
  initialModel($.props);

const positionActionsUpdate = positionActions.update(($, message) => {
  const current: Current = $;
  const params = positionParams($.props);

  const changeForm = (fields: Partial<typeof PositionForms.Type>) => {
    const next = $.evolve(fields);
    const owner = walletScope($.reads.wallet);
    if (owner === null) return next;
    const { chosen, enter, exit, pendingAmounts, validators, openedOffer } =
      next.model;
    return next.send(
      PositionDraftKey,
      ChangedPositionDraft.make({
        draft: {
          ...params,
          owner: walletScopeOwnerArgs(owner),
          forms: {
            chosen,
            enter: enter.submitted ? { ...enter, submitted: false } : enter,
            exit: exit.submitted ? { ...exit, submitted: false } : exit,
            pendingAmounts,
            validators,
            openedOffer,
          },
        },
      })
    );
  };

  /** Loads the page the list, as now browsed, has nothing to offer without. */
  const browse = (
    to: Partial<
      Pick<PositionActionsModel, "validatorSearch" | "validatorsViewMore">
    >
  ) => {
    const next = $.evolve(to);
    // What a search read so far is an earlier one's: its own answer settles.
    if (to.validatorSearch?.trim()) return next;
    const { missingPage } = picker.resolve({ ...current, model: next.model });
    return missingPage ? next.loadMore(missingPage) : next;
  };

  const rememberValidators = ({ offerId, chosen }: ValidatorSelection) =>
    changeForm({
      validators: [
        ...$.model.validators.filter((saved) => saved.offerId !== offerId),
        { offerId, chosen },
      ],
    });

  /**
   * Starts a pending action, or opens the validators it needs chosen;
   * `track` reports the press. A choice from the selection that starts
   * nothing closes it.
   */
  const runPendingAction = (
    offer: PositionPendingAction | undefined,
    selection: ValidatorSelection | null,
    track: ReturnType<typeof trackEvent>
  ) => {
    const { integration, upToDate } = current.props.position;
    const wallet = connectedWallet(current.reads.wallet);
    const tracked = $.run(track);
    if (integration === null) return tracked;
    const decision = pendingActionDecision({
      integration,
      offer,
      upToDate,
      validators: selection?.chosen.map(({ address }) => address) ?? null,
      wallet,
    });
    switch (decision._tag) {
      case "Unavailable":
        return selection === null
          ? tracked
          : tracked.evolve({
              selection: null,
              explicit: true,
              validatorSearch: "",
              validatorsViewMore: false,
            });
      case "Open": {
        return tracked.evolve({
          selection: restoreSelection(decision.selection, $.model.validators),
          explicit: true,
          validatorSearch: "",
          validatorsViewMore: false,
        });
      }
      case "Start": {
        if (wallet?.network == null) return tracked;
        const intake = manageReviewIntake({
          balance: decision.offer.yieldBalance,
          network: wallet.network,
          prepared: decision.prepared,
          redelegatesTo: decision.redelegatesTo,
        });
        return (selection ? rememberValidators(selection).run(track) : tracked)
          .evolve({
            starting: true,
            ...(selection ? { selection, explicit: true } : {}),
          })
          .run(
            pushReview(
              PositionActionRoute.PositionManageReview({
                params,
                search: { intake },
              })
            )
          );
      }
    }
  };

  /** Runs the selection's action with the validators chosen. */
  const submitValidators = (selection: ValidatorSelection) => {
    const offer = offersOf(current).find(
      (candidate) => candidate.id === selection.offerId
    );
    return offer === undefined
      ? $.evolve({ selection: null, explicit: true, validatorSearch: "" })
      : runPendingAction(
          offer,
          selection,
          trackEvent("Validators submitted", {
            type: offer.pendingAction.type,
            validators: selection.chosen.map(({ address }) => address),
            yieldId: $.props.integrationId,
          })
        );
  };

  switch (message._tag) {
    case "SelectedAction":
      return changeForm({ chosen: message.action });
    case "ApproachedPage":
      return $.send(PageIntentKey, message);
    case "ChangedExitAmount":
      return changeForm({
        exit: {
          ...$.model.exit,
          amount: message.value,
          useMax: false,
          exitSource: shownExitSource(current),
        },
      });
    case "PressedExitMax":
      return changeForm({
        exit: {
          ...$.model.exit,
          useMax: true,
          exitSource: shownExitSource(current),
        },
      }).run(
        trackEvent("Position details page max clicked", {
          yieldId: $.props.integrationId,
        })
      );
    case "ToggledExitBalancePrecision":
      return $.evolve({ exitBalanceExpanded: !$.model.exitBalanceExpanded });
    case "OpenedExitSources":
      return $.evolve({ exitSourcesOpen: true });
    case "ClosedExitSources":
      return $.evolve({ exitSourcesOpen: false });
    case "SelectedExitSource":
      return message.exitSource === shownExitSource(current)
        ? $.evolve({ exitSourcesOpen: false })
        : changeForm({
            exit: {
              ...$.model.exit,
              // An amount in one token means nothing in another.
              amount: "",
              useMax: false,
              exitSource: message.exitSource,
            },
          }).evolve({ exitSourcesOpen: false });
    case "PressedExit": {
      const exit = exitOf(current);
      const wallet = connectedWallet(current.reads.wallet);
      if (
        exit === null ||
        exit.submission._tag !== "Start" ||
        wallet?.network == null
      ) {
        return $.evolve({ exit: { ...$.model.exit, submitted: true } });
      }
      const intake = exitReviewIntake({
        balances: $.props.position.balancesByType?.get("active") ?? [],
        network: wallet.network,
        receiveToken: exit.receiveToken,
        request: exit.submission.prepared.request,
        unstakeToken: exit.submission.token,
      });
      return $.run(
        pushReview(
          PositionActionRoute.PositionExitReview({ params, search: { intake } })
        )
      );
    }
    case "OpenedReceiveTokens":
      return $.evolve({ receiveTokensOpen: true }).run(
        trackEvent("Exit receive token modal opened")
      );
    case "ClosedReceiveTokens":
      return $.evolve(closedReceiveTokens);
    case "SearchedReceiveTokens":
      return $.evolve({ receiveTokenSearch: message.value });
    case "SelectedReceiveToken":
      return changeForm({
        exit: { ...$.model.exit, receiveToken: message.address },
      }).evolve(closedReceiveTokens);
    case "PressedReveal":
      return $.emit(PositionActionsEvents.PressedReveal());
    case "PressedRetryPosition":
      return $.emit(PositionActionsEvents.PressedRetry());
    case "ChangedEnterAmount":
      return changeForm({
        enter: { ...$.model.enter, amount: message.value, useMax: false },
      });
    case "PressedEnterMax":
    case "PressedEnterMin": {
      const form = enterOf(current)?.entry.form;
      const fill =
        message._tag === "PressedEnterMax" ? form?.fillMax : form?.fillMin;
      if (!fill) return $.model;
      const properties = { yieldId: $.props.integrationId };
      return changeForm({ enter: { ...$.model.enter, ...fill } }).run(
        fill.useMax
          ? trackEvent("Position details page max clicked", properties)
          : trackEvent("Position details page min clicked", properties)
      );
    }
    case "OpenedEnterTokens":
      return $.evolve({ enterTokensOpen: true });
    case "ClosedEnterTokens":
      return $.evolve({ enterTokensOpen: false });
    case "SelectedEnterToken": {
      const enter = selectEnterToken(current, message.id);
      return enter === null
        ? $.evolve({ enterTokensOpen: false })
        : changeForm({ enter }).evolve({ enterTokensOpen: false });
    }
    case "ChangedTronOpen":
      return $.evolve({ tronOpen: message.open });
    case "SelectedTronResource":
      return changeForm({
        enter: { ...$.model.enter, tronResource: message.value },
      }).evolve({ tronOpen: false });
    case "PressedEnter": {
      const submission = enterOf(current)?.entry.form.submission;
      if (submission?._tag === "Invalid") {
        return $.evolve({ enter: { ...$.model.enter, submitted: true } });
      }
      if (submission?._tag !== "StartYieldFlow") return $.model;
      return $.run(
        pushReview(
          PositionActionRoute.PositionStakeReview({
            params,
            search: { intake: submission.intake },
          })
        )
      );
    }
    case "PressedRevealTokenBalance":
    case "PressedHideTokenBalance": {
      const change = EntryAmountPanel.changeBalance(
        enterOf(current)?.entry.form.revealTarget ?? null,
        message._tag === "PressedHideTokenBalance",
        (reveal) => Msg.EndedTokenReveal({ reveal })
      );
      return change
        ? $.evolve({ tokenReveal: change.reveal }).run(change.command)
        : $.model;
    }
    case "EndedTokenReveal":
      return $.model.tokenReveal === "revealing"
        ? $.evolve({ tokenReveal: message.reveal })
        : $.model;
    case "ToggledBalancePrecision":
      return $.evolve({ balanceExpanded: !$.model.balanceExpanded });
    case "PressedRetryBalance": {
      const owner = walletScope($.reads.wallet);
      return owner === null
        ? $.model
        : $.run(RetryTokenBalances.make(walletScopeOwnerArgs(owner)));
    }
    case "ToggledPendingAmount":
      return changeForm({
        openedOffer:
          $.model.openedOffer === message.offerId ? null : message.offerId,
      });
    case "ChangedPendingAmount":
      return changeForm({
        pendingAmounts: enterPendingActionAmount({
          amount: message.value,
          amounts: $.model.pendingAmounts,
          key: message.key,
          offers: offersOf(current),
        }),
      });
    case "PressedPendingAction": {
      const offer = offersOf(current).find(
        (candidate) => candidate.id === message.offerId
      );
      return offer === undefined
        ? $.model
        : runPendingAction(
            offer,
            null,
            trackEvent("Pending action clicked", {
              type: offer.pendingAction.type,
              yieldId: $.props.integrationId,
            })
          );
    }
    case "ChoseValidator": {
      const selection = selectionOf(current);
      // A start under way: Review replaces the page next.
      if (selection === null || $.model.starting) return $.model;
      const { items, kept } = picker.resolve(current);
      const validator = [...kept, ...items].find(
        (candidate) => candidate.key === message.key
      );
      const offer = offersOf(current).find(
        (candidate) => candidate.id === selection.offerId
      );
      if (validator === undefined || offer === undefined) return $.model;
      const next = toggleValidator({
        network: offer.yieldBalance.token.network,
        selection,
        validator,
      });
      // One validator alone is the choice: it runs the action.
      return next.multiSelect
        ? rememberValidators(next).evolve({ selection: next, explicit: true })
        : submitValidators(next);
    }
    case "SubmittedValidators": {
      const selection = selectionOf(current);
      return selection === null || $.model.starting
        ? $.model
        : submitValidators(selection);
    }
    case "ClosedValidators":
      return $.evolve({
        selection: null,
        explicit: true,
        validatorSearch: "",
        validatorsViewMore: false,
      });
    case "SearchedValidators":
      return browse({ validatorSearch: message.value });
    case "PressedViewAllValidators":
      return browse({ validatorsViewMore: true });
    case "SettledValidators":
      return browse({});
    case "PressedRetryValidators": {
      const { failed } = picker.resolve(current);
      if (!failed) return $.model;
      const retried = failed.page ? $.loadMore(failed.page) : $.evolve({});
      return failed.reads
        ? retried.run(
            RetryValidatorReads.make(failed.reads).pipe(Command.asNoop)
          )
        : retried;
    }
    case "ReachedValidatorsEnd": {
      const { nextPage } = picker.resolve(current);
      return nextPage ? $.loadMore(nextPage) : $.model;
    }
  }
});

/**
 * The actions' view: the pending actions' cards, then the amount actions,
 * as tabs when there are two, and the validator selection over them.
 */
const positionActionsView = (h: H, current: Current) => {
  const { model } = current;
  const { position, revealing, revealFailed } = current.props;
  const { integration, page, balancesByType } = position;
  const { translator, configuration } = current.reads.instance;
  const { t } = translator;
  if (page._tag === "Loading") {
    return PositionActionsSkeleton(h, {
      testId: "position-details-skeleton",
    });
  }
  if (integration === null || balancesByType === null) {
    return Stack(h).attr("hidden", "");
  }
  const offers = offersOf(current);
  const gate = positionKyc.resolve(current);
  const exit = exitOf(current, gate);
  const actions = resolvePositionDetailsAmountActions({
    canEnter: enterSupport(position, current.reads.wallet) === "Open",
    canExit: integration.status.exit && exit !== null,
  });
  const walletLimit =
    isLimitedByWallet(current.props, current.reads.wallet) &&
    Text(h, { variant: "caption", tone: "muted", icon: "InfoIcon" }).children(
      t("position_details.wallet_limited", {
        wallet: current.reads.wallet.connection.connector?.name,
      })
    );
  if (actions.length === 0 && offers.length === 0) {
    return (
      walletLimit ||
      Text(h, { tone: "muted" }).children(t("position_details.no_actions"))
    );
  }
  const action =
    model.chosen !== null && actions.includes(model.chosen)
      ? model.chosen
      : actions[0];
  const labels: Record<PositionDetailsAmountAction, string> = {
    enter: getYieldTypeLabels(integration, t).cta,
    exit: t(
      `position_details.unstake_label.${getExtendedYieldType(integration)}` as const
    ),
  };
  const selection = selectionOf(current, offers);
  const amount: AmountView = {
    position,
    integration,
    translator,
    configuration,
    notice: gate.notice,
  };
  const form = Stack(h, { gap: 12, grow: true }).children(
    action === "exit" &&
      exitView(h, {
        ...amount,
        position,
        exit,
        controls: model,
        connected: connectedWallet(current.reads.wallet) !== null,
        fee: current.queries.exitFee,
        revealing,
        revealFailed,
      }),
    action === "enter" &&
      enterView(h, {
        ...amount,
        projection: enterOf(current, gate),
        controls: model,
      })
  );
  const amountActions =
    actions.length > 1 && action !== undefined
      ? Tabs(h, {
          key: "position-actions",
          tabs: actions.map((value) => ({ value, label: labels[value] })),
          value: action,
          onChange: (value) => Msg.SelectedAction({ action: value }),
          label: t("position_details.actions_label"),
          transitionContent: current.props.transitionTabs,
          content: form,
        })
      : form;
  return Stack(h, { gap: 16, grow: true }).children(
    pendingActionsView(h, {
      integration,
      offers,
      upToDate: position.upToDate,
      openedOffer: model.openedOffer,
      translator,
      shrink: !configuration.disableResizingInputFontSize,
    }),
    walletLimit,
    offers.length > 0 && actions.length > 0
      ? Stack(h, { gap: 8, grow: true }).children(
          Text(h, { variant: "label", tone: "muted" }).children(
            t("position_details.manage_position")
          ),
          amountActions
        )
      : amountActions,
    selection &&
      validatorSelectionView(h, {
        integration,
        selection,
        upToDate: position.upToDate,
        controls: model,
        translator,
        listed: picker.resolve(current),
      })
  );
};

/**
 * A position's actions. The page passes its clock and its confidential
 * balances' reveal.
 */
export const PositionActions = Component.provide(
  positionActions.make({
    init: positionActionsInit,
    update: positionActionsUpdate,
    view: (h, model) =>
      positionActionsView(h, {
        props: h.props,
        reads: h.reads,
        queries: h.queries,
        model,
      }),
  }),
  [
    EntryAmountPanel.layer,
    RetryTokenBalances.layer,
    RetryValidatorReads.layer,
  ] as const
);
