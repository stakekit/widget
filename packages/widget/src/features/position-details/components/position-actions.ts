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
import { tokenString } from "../../../domain/token/token.ts";
import { ActionSimulation } from "../../../queries/action-simulation/action-simulation.ts";
import { walletScopeOwnerArgs } from "../../../queries/conventions.ts";
import { TokenBalances } from "../../../queries/token-balances/token-balances.ts";
import { yieldRoutes } from "../../../services/navigation/routes.ts";
import { opaque } from "../../../shared/effect/held-schema.ts";
import { Skeleton, Stack, Tabs, Text } from "../../../ui/index.ts";
import type { KycStatusResult } from "../../kyc/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import type { PositionValidatorQueries } from "../../validator-selection/index.ts";
import { positionValidatorPicker } from "../../validator-selection/views.ts";
import type { WalletShare } from "../../wallet/index.ts";
import { WalletKey } from "../../wallet/views.ts";
import {
  WidgetInstanceKey,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { PageIntentKey } from "../../widget-shell/index.ts";
import { EntryBalanceReveal } from "../../yield-entry/index.ts";
import { EntryAmountPanel } from "../../yield-entry/views.ts";
import { getYieldTypeLabels } from "../../yield-presentation/index.ts";
import {
  getLeadingPendingAction,
  type PositionDetailsAmountAction,
  resolvePositionDetailsAmountActions,
} from "../model/hub.ts";
import {
  pendingActionDecision,
  deepLinkedValidatorSelection,
  enterPendingActionAmount,
  type PositionPendingAction,
  toggleValidator,
  ValidatorSelection,
} from "../model/pending-actions.ts";
import { PositionForms } from "../model/position-draft.ts";
import { emptyPositionEnterForm } from "../model/position-enter.ts";
import { emptyPositionExitForm, positionExit } from "../model/position-exit.ts";
import {
  exitReviewIntake,
  manageReviewIntake,
} from "../model/review-intakes.ts";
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
  walletScope,
  type PositionActionFacts,
} from "./position-details-source.ts";
import {
  ChangedPositionDraft,
  PositionDraftKey,
} from "./position-draft-key.ts";
import {
  entryFor,
  enterView,
  type EntryQueries,
} from "./position-enter-action.ts";
import { exitView, type ExitFee } from "./position-exit-action.ts";
import {
  pendingActionsView,
  offersFor,
  restoreSelection,
  validatorSelectionView,
} from "./position-pending-actions.ts";

/** Where the actions go: the Review of the flow each one starts. */
const PositionActionRoute = Route.union({
  PositionStakeReview: yieldRoutes.PositionStakeReview,
  PositionExitReview: yieldRoutes.PositionExitReview,
  PositionManageReview: yieldRoutes.PositionManageReview,
});

const PositionActionsEvents = UiSchema.TaggedEnum({
  /** A confidential position's balances are to be revealed to exit. */
  PressedReveal: {},
});

const PositionActionsModel = Schema.Struct({
  ...PositionForms.fields,
  receiveTokensOpen: Schema.Boolean,
  receiveTokenSearch: Schema.String,
  enterTokensOpen: Schema.Boolean,
  tronOpen: Schema.Boolean,
  /** Where revealing a confidential entry token's balance stands. */
  tokenReveal: EntryBalanceReveal,
  /** The entry token's balance shows at full precision. */
  balanceExpanded: Schema.Boolean,
  /**
   * The validator selection the user opened or changed; while `explicit` is
   * false, a deep-linked selection (`selectValidator`) shows instead.
   */
  selection: Schema.NullOr(ValidatorSelection),
  explicit: Schema.Boolean,
  validatorSearch: Schema.String,
  validatorsViewMore: Schema.Boolean,
  /**
   * A choice started a flow: its Review replaces the page next, so the
   * selection stays open and ignores further choices meanwhile.
   */
  starting: Schema.Boolean,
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
    PositionValidatorQueries &
    Readonly<{ kycStatus?: KycStatusResult; exitFee?: ExitFee }>;
}>;

const exitOf = (current: Current, gate = positionKyc.resolve(current)) => {
  const { integration, balancesByType } = current.props.position;
  return positionExit({
    integration,
    balancesByType,
    form: current.model.exit,
    kycBlocking: gate.blocking,
    wallet: connectedWallet(current.reads.wallet),
  });
};

const enterOf = (current: Current, gate = positionKyc.resolve(current)) =>
  entryFor(
    current.queries,
    current.model.enter,
    current.props.position,
    current.reads.wallet,
    current.reads.instance.configuration,
    gate.blocking,
    gate.loading
  );

const offersOf = ({ props, model }: Current) =>
  offersFor(props.position, model.pendingAmounts);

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

const picker = positionValidatorPicker<Current>(
  (current) => {
    const { integration } = current.props.position;
    return integration &&
      isYieldValidatorSelectionRequired(integration) &&
      selectionOf(current) !== null
      ? {
          yieldDto: integration,
          validatorsConfig:
            current.reads.instance.configuration.validatorsConfig,
        }
      : null;
  },
  (current) => current.model.validatorSearch
);

const listedValidators = (current: Current, selection: ValidatorSelection) => {
  const listed = picker.resolve(current);
  if (!selection.excluded.length) return listed;
  const excluded = new Set(selection.excluded);
  return {
    ...listed,
    items: listed.items.filter((item) => !excluded.has(item.key)),
  };
};

const positionActions = Html.component({
  name: "PositionActions",
  props: PositionActionsProps,
  model: PositionActionsModel,
  message: Msg,
  events: PositionActionsEvents,
  reads: { wallet: WalletKey, instance: WidgetInstanceKey },
  queries: {
    ...positionKyc.queries,
    exitFee: {
      query: ActionSimulation,
      args: (current) => {
        if (current.reads.instance.configuration.hideGasFee) return undefined;
        const command = exitOf(current)?.simulation ?? null;
        return command === null
          ? undefined
          : { command, intent: "exit" as const };
      },
    },
    tokenBalances: {
      query: TokenBalances,
      dropPrevious: true,
      args: (current) => {
        const scope = walletScope(current.reads.wallet);
        const { integration } = current.props.position;
        return scope !== null && integration?.status.enter === true
          ? walletScopeOwnerArgs(scope)
          : undefined;
      },
    },
    ...EntryAmountPanel.queries(
      (current: Current) => enterOf(current)?.entry ?? null
    ),
    ...picker.queries,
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
  exit: emptyPositionExitForm,
  receiveTokensOpen: false,
  receiveTokenSearch: "",
  enter: emptyPositionEnterForm,
  enterTokensOpen: false,
  tronOpen: false,
  tokenReveal: "idle",
  balanceExpanded: false,
  pendingAmounts: [],
  validators: [],
  openedOffer: null,
  ...props.draft,
  selection: null,
  explicit: props.draft !== undefined,
  validatorSearch: "",
  validatorsViewMore: false,
  starting: false,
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
    const { integration } = current.props.position;
    const wallet = connectedWallet(current.reads.wallet);
    const tracked = $.run(track);
    if (integration === null) return tracked;
    const decision = pendingActionDecision({
      amounts: $.model.pendingAmounts,
      integration,
      offer,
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
        exit: { ...$.model.exit, amount: message.value, useMax: false },
      });
    case "PressedExitMax":
      return changeForm({ exit: { ...$.model.exit, useMax: true } }).run(
        trackEvent("Position details page max clicked", {
          yieldId: $.props.integrationId,
        })
      );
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
      return $.evolve({ receiveTokensOpen: false, receiveTokenSearch: "" });
    case "SearchedReceiveTokens":
      return $.evolve({ receiveTokenSearch: message.value });
    case "SelectedReceiveToken":
      return changeForm({
        exit: { ...$.model.exit, receiveToken: message.address },
      }).evolve({
        receiveTokensOpen: false,
        receiveTokenSearch: "",
      });
    case "PressedReveal":
      return $.emit(PositionActionsEvents.PressedReveal());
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
      const option = enterOf(current)?.tokenOptions.find(
        (candidate) => tokenString(candidate.token) === message.id
      );
      // An amount in the previous token means nothing in the new one.
      return option === undefined
        ? $.evolve({ enterTokensOpen: false })
        : changeForm({
            enter: {
              ...$.model.enter,
              amount: null,
              useMax: false,
              token: option.token,
            },
          }).evolve({ enterTokensOpen: false });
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
      const validator = listedValidators(current, selection).items.find(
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
      return $.evolve({ validatorSearch: message.value });
    case "PressedViewAllValidators":
      return $.evolve({ validatorsViewMore: true });
    case "ReachedValidatorsEnd":
      switch (picker.resolve(current).pages) {
        case "searched":
          return $.loadMore("searchedValidators");
        case "directory":
          return $.loadMore("validators");
        case "none":
          return $.model;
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
    return Stack(h, { gap: 16, grow: true })
      .attr("data-testid", "position-details-skeleton")
      .attr("aria-busy", "true")
      .children(
        Skeleton(h, { shape: "rect", height: "md" }),
        Skeleton(h, { shape: "rect", height: "panel" }),
        Skeleton(h, { shape: "line", variant: "caption", width: "half" }),
        Stack(h, { grow: true, justify: "end" }).children(
          Skeleton(h, { shape: "rect", height: "cta" })
        )
      );
  }
  if (integration === null || balancesByType === null) {
    return Stack(h).attr("hidden", "");
  }
  const offers = offersOf(current);
  const gate = positionKyc.resolve(current);
  const exit = exitOf(current, gate);
  const actions = resolvePositionDetailsAmountActions({
    canEnter: integration.status.enter,
    canExit:
      integration.status.exit &&
      (exit !== null || position.revealState === "hidden"),
  });
  if (actions.length === 0 && offers.length === 0) {
    return Text(h, { tone: "muted" }).children(
      t("position_details.no_actions")
    );
  }
  const action =
    model.chosen !== null && actions.includes(model.chosen)
      ? model.chosen
      : actions[0];
  const ctaVariant =
    getLeadingPendingAction(offers) === null ? "primary" : "secondary";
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
    ctaVariant,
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
      openedOffer: model.openedOffer,
      translator,
      shrink: !configuration.disableResizingInputFontSize,
    }),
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
        controls: model,
        translator,
        listed: listedValidators(current, selection),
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
  [EntryAmountPanel.layer] as const
);
