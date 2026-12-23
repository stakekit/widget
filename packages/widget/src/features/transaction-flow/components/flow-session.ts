/**
 * The lifetime the two Transaction Flows share, from arrival on Review to how
 * the flow ends. A flow names its routes as `stages`; this Module decides
 * which of them each arrival, exit and finish leads to.
 */
import { DateTime, Effect, Schema, Stream } from "effect";
import {
  Command,
  Component,
  type Route,
  Router,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import type { Html } from "effect/ui/html";

import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { TransactionExecutions } from "../../../services/transaction-workflow/transaction-executions.ts";
import type { TransactionWorkflowInput } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";
import {
  ErrorState,
  PaneTransition,
  Spinner,
  Stack,
  VisuallyHidden,
} from "../../../ui/index.ts";
import { trackEvent } from "../../tracking/views.ts";
import { slowStepSubscription } from "../../transaction-steps/views.ts";
import { PageContainer } from "../../widget-shell/views.ts";
import {
  arriveAt,
  type FlowPage,
  type FlowSession,
  Handoff,
  initialSession,
  signingWallet,
} from "../model/flow-session.ts";
import { EndFlow } from "./end-flow.ts";
import {
  TransactionFlowPageHeader,
  type TransactionFlowTrail,
} from "./flow-page-header.ts";
import type { FlowPageView } from "./steps-page.ts";

export class RetryExecution extends Command.Service<RetryExecution>()(
  "@stakekit/widget/features/transaction-flow/RetryExecution",
  { args: { id: Schema.String } }
) {
  static readonly layer = this.toLayer(
    Effect.map(
      TransactionExecutions,
      (executions) =>
        ({ id }) =>
          executions.retry(id)
    )
  );
}

type RouteValue = Readonly<{ _tag: string; params: object; search: object }>;

/** The tags of the routes that `Params` alone open. */
type OpenedBy<Params, Value extends RouteValue> = Value extends RouteValue
  ? Params extends Value["params"]
    ? {} extends Value["search"]
      ? Value["_tag"]
      : never
    : never
  : never;

/**
 * One flow's routes, by tag. The others open with `review`'s params: `base`,
 * the page it starts from, where leaving leads; `finish`, where Done leads.
 * Where `base` is the Review itself, that page shows the action as it stands,
 * so going back to it is safe even once a transaction was sent.
 */
type FlowStage<
  Value extends RouteValue,
  Review extends Value = Value,
> = Review extends RouteValue
  ? Readonly<{
      base: OpenedBy<Review["params"], Value>;
      review: Review["_tag"];
      steps: OpenedBy<Review["params"], Value>;
      complete: OpenedBy<Review["params"], Value>;
      finish: OpenedBy<Review["params"], Value>;
    }>
  : never;

/**
 * Whether a transaction went out, or its wallet can still send it, that a new
 * action would repeat. A Direct Transaction alone doesn't count: its Ledger
 * and its open request resume it from Review.
 */
const sentAction = (state: TransactionExecution | null) =>
  state !== null &&
  state.transactions.some(({ kind, sent }) => sent && kind !== "Direct");

/** Compose one routed component with the Session and its Execution lifetime. */
export const defineTransactionFlow = <
  Routes extends Route.AnyUnion &
    Schema.Codec<RouteValue, unknown> & {
      readonly routes: Readonly<Record<string, Route.Any>>;
    },
  Intake extends Schema.Top,
  Source extends Schema.Top,
>({
  name,
  routes,
  stages,
  intake: intakeSchema,
  source: sourceSchema,
  ownerOf,
  sameAction,
  finished,
}: Readonly<{
  name: "borrow-flow" | "yield-flow";
  routes: Routes;
  stages: ReadonlyArray<FlowStage<Routes["Type"]>>;
  intake: Intake;
  source: Source;
  ownerOf: (intake: Intake["Type"]) => WalletScopeOwner;
  /**
   * Whether confirming either would do the same, whatever figures they show:
   * those are read again while the flow runs.
   */
  sameAction: (one: Intake["Type"], other: Intake["Type"]) => boolean;
  finished: (state: TransactionExecution) => boolean;
}>) => {
  type FlowRoute = Routes["Type"];
  type Stage = (typeof stages)[number];

  const places = new Map<string, Readonly<{ page: FlowPage; stage: Stage }>>(
    stages.flatMap((stage) => [
      [stage.review, { page: "Review", stage }],
      [stage.steps, { page: "Steps", stage }],
      [stage.complete, { page: "Complete", stage }],
    ])
  );
  const pageOf = (route: FlowRoute) => places.get(route._tag)?.page ?? null;
  /** The route tagged `tag` for what `from` is about. */
  const routeAt = (tag: string, from: FlowRoute): FlowRoute => {
    const given: Readonly<Record<string, unknown>> = { ...from.params };
    const params = Object.keys(routes.routes[tag]?.params ?? {}).map(
      (param) => [param, given[param]]
    );
    return { _tag: tag, params: Object.fromEntries(params), search: {} };
  };
  const samePath = (one: FlowRoute, other: FlowRoute) =>
    routes.printPath(one) === routes.printPath(other);

  const fields = {
    route: routes,
    /** The last of the flow's routes, whose page draws until its exit ends. */
    shown: routes,
    /** The Review the Session was confirmed on, or shows. */
    review: Schema.NullOr(routes),
    /** Where the flow is ending, while it passes its own routes on the way. */
    ending: Schema.NullOr(routes),
    intake: Schema.NullOr(intakeSchema),
    handoff: Schema.NullOr(Handoff),
    nextHandoff: Schema.Number,
    source: Schema.NullOr(sourceSchema),
    state: Schema.NullOr(TransactionExecution),
    failed: Schema.Boolean,
    slowStep: Schema.NullOr(Schema.String),
    leaving: Schema.NullOr(Router.Attempt),
    completedAt: Schema.NullOr(Schema.DateTimeUtc),
  };
  type Session = FlowSession<Intake["Type"], Source["Type"]> &
    Readonly<{
      route: FlowRoute;
      shown: FlowRoute;
      review: FlowRoute | null;
      ending: FlowRoute | null;
      failed: boolean;
      slowStep: string | null;
      leaving: Router.Attempt | null;
      completedAt: DateTime.Utc | null;
    }>;
  const messages = {
    NavigatedToSteps: { outcome: Router.Outcome },
    ChangedWorkflow: {
      state: TransactionExecution,
      at: Schema.optionalKey(Schema.DateTimeUtc),
    },
    FailedExecution: {},
    WentSlow: { stepId: Schema.String },
    PressedRetry: {},
    /** Back, Cancel or Leave: where it leads is decided on arrival. */
    PressedBack: {},
    RequestedLeave: { attempt: Router.Attempt },
    ConfirmedLeave: {},
    CancelledLeave: {},
    PressedLeaveUnavailable: {},
  };
  const Message = UiSchema.TaggedEnum(messages);
  // Written out, as a tagged enum over a generic Schema can't be narrowed.
  type Message =
    | typeof Message.Type
    | Readonly<{ _tag: "ChangedRoute"; route: FlowRoute }>
    | FinishedFlow;
  /** Done, or the page Complete opens instead, over where Done leads. */
  type FinishedFlow = Readonly<{ _tag: "FinishedFlow"; open?: FlowRoute }>;
  /** What the flow's props say about the Session. */
  type Host = Readonly<{
    owner: WalletScopeKey | null;
    /** The intake a Review route carries; null without one. */
    intakeOf: (route: FlowRoute) => Intake["Type"] | null;
  }>;

  const executionId = (id: number) => `${name}:${id}`;
  const owns = (owner: WalletScopeKey | null, model: Pick<Session, "intake">) =>
    model.intake === null ||
    (owner !== null && sameWalletScopeOwner(owner, ownerOf(model.intake)));

  /** The Handoff goes in the update that navigates, so its block can't stop it. */
  const end = <Model extends Session>(
    model: Model,
    from: FlowRoute,
    to: "base" | "finish",
    open: FlowRoute | null = null
  ) => {
    const stage = places.get(from._tag)?.stage;
    if (stage === undefined) return { model, commands: [] };
    const ending = routeAt(stage[to], from);
    return {
      model: { ...model, handoff: null, leaving: null, ending },
      commands: [
        EndFlow.make({
          to: ending,
          own: stages
            .filter(({ finish }) => finish === stage.finish)
            .flatMap(({ review, steps, complete }) => [
              review,
              steps,
              complete,
            ]),
          open,
        }).pipe(Command.asNoop),
      ],
    };
  };

  const arrive = <Model extends Session>(
    model: Model,
    route: FlowRoute,
    host: Host
  ) => {
    const place = places.get(route._tag);
    // The last page still draws its exit, but its Execution ends here: it must
    // not ask the wallet for another step once the user left.
    if (place === undefined) {
      return {
        model: {
          ...model,
          route,
          handoff: null,
          ending: null,
          slowStep: null,
          leaving: null,
        },
        commands: [],
      };
    }
    const { page, stage } = place;
    const { leave, ...arrived } = arriveAt(
      model,
      page,
      page === "Review" ? host.intakeOf(route) : null,
      finished
    );
    const next = {
      ...model,
      ...arrived,
      route,
      shown: route,
      ending: null,
      slowStep: null,
      leaving: null,
      ...(page === "Review"
        ? { review: route, failed: false, completedAt: null }
        : {}),
    };
    // Without a Session to show, or for another wallet, it leaves.
    return (leave || !owns(host.owner, arrived)) &&
      !samePath(route, routeAt(stage.base, route))
      ? end(next, route, "base")
      : { model: next, commands: [] };
  };

  const changeRoute = <Model extends Session>(
    model: Model,
    route: FlowRoute,
    host: Host
  ) => {
    const { ending, intake, review } = model;
    if (ending !== null && places.has(route._tag) && !samePath(route, ending)) {
      return { model: { ...model, route }, commands: [] };
    }
    const left = places.get(model.route._tag);
    const arriving = host.intakeOf(route);
    // A Review of the Session's action is the one it left, also one opened
    // anew with other figures. Another action's, such as another
    // collateral's, starts another Session.
    const returned =
      (review !== null && routes.print(route) === routes.print(review)) ||
      (intake !== null && arriving !== null && sameAction(arriving, intake));
    if (!returned || left === undefined || left.page === "Review") {
      return arrive(model, route, host);
    }
    const past = { ...model, route };
    if (left.page === "Complete") return end(past, route, "finish");
    const sent = sentAction(model.state);
    if (sent && left.stage.base !== left.stage.review) {
      return end(past, route, "base");
    }
    const arrived = arrive(model, route, host);
    return {
      ...arrived,
      commands:
        sent || !owns(host.owner, model)
          ? arrived.commands
          : [...arrived.commands, trackEvent("Action steps cancelled")],
    };
  };

  /** A Session opened on `route`, and the Commands its component starts with. */
  const open = (route: FlowRoute, host: Host) =>
    arrive(
      {
        ...initialSession,
        route,
        shown: route,
        review: null,
        ending: null,
        failed: false,
        slowStep: null,
        leaving: null,
        completedAt: null,
      },
      route,
      host
    );

  /** The Handoff and its navigation are issued in the same update. */
  const handOff = <Model extends Session, Msg, Events>(
    $: Component.Step<Model, Msg | Message, Events>,
    owner: WalletScopeKey | null,
    source: Source["Type"]
  ) => {
    const { model } = $;
    const place = places.get(model.route._tag);
    if (
      place?.page !== "Review" ||
      model.handoff !== null ||
      model.intake === null ||
      !owns(owner, model)
    ) {
      return $;
    }
    return $.set({
      ...model,
      source,
      handoff: { _tag: "Waiting", id: model.nextHandoff },
      nextHandoff: model.nextHandoff + 1,
    }).run(
      Router.push(routes, routeAt(place.stage.steps, model.route)).pipe(
        Command.map((outcome) => Message.NavigatedToSteps({ outcome }))
      )
    );
  };

  /** Ends the flow where it started, unless it is on its way out already. */
  const leave = <Model extends Session, Msg, Events, R>(
    $: Component.Step<Model, Msg | Message, Events, R>
  ) => {
    if ($.model.ending !== null) return $;
    const next = end($.model, $.model.route, "base");
    return $.set(next.model).run(...next.commands);
  };

  const update = <Model extends Session, Msg, Events, R>(
    $: Component.Step<Model, Msg | Message, Events, R>,
    host: Host,
    message: Message
  ) => {
    const { model } = $;
    const { handoff, leaving } = model;
    switch (message._tag) {
      case "ChangedRoute": {
        const next = changeRoute(model, message.route, host);
        return $.set(next.model).run(...next.commands);
      }
      case "NavigatedToSteps":
        return message.outcome === "blocked" && handoff?._tag === "Waiting"
          ? $.set({ ...model, handoff: null })
          : $;
      case "ChangedWorkflow": {
        if (handoff?._tag !== "Running") return $;
        const complete = finished(message.state);
        const place = places.get(model.route._tag);
        const changed = $.set({
          ...model,
          state: message.state,
          // A declined signature can make a held question irrelevant.
          leaving: message.state.leaveGuarded ? leaving : null,
          completedAt:
            model.completedAt ?? (complete ? (message.at ?? null) : null),
        });
        return complete && place?.page === "Steps"
          ? changed.run(
              Router.replace(
                routes,
                routeAt(place.stage.complete, model.route)
              ).pipe(Command.asNoop)
            )
          : changed;
      }
      case "FailedExecution":
        return $.set({ ...model, failed: true });
      case "WentSlow":
        return $.set({ ...model, slowStep: message.stepId });
      case "PressedRetry":
        return handoff?._tag !== "Running"
          ? $
          : $.run(
              RetryExecution.make({ id: executionId(handoff.id) }).pipe(
                Command.asNoop
              )
            );
      case "PressedBack":
        return $.run(Router.Back.make().pipe(Command.asNoop));
      case "RequestedLeave":
        return owns(host.owner, model)
          ? $.set({ ...model, leaving: message.attempt })
          : $.set({ ...model, handoff: null, state: null, leaving: null }).run(
              Router.Retry.make({ attempt: message.attempt }).pipe(
                Command.asNoop
              )
            );
      case "ConfirmedLeave":
        // Drop the block and the Execution before retrying. The last figures
        // remain, for where the navigation arrives and for the exit drawn.
        return leaving === null
          ? $
          : $.set({ ...model, handoff: null, leaving: null }).run(
              Router.Retry.make({ attempt: leaving }).pipe(Command.asNoop)
            );
      case "CancelledLeave":
        return $.set({ ...model, leaving: null });
      case "PressedLeaveUnavailable":
        return leave($);
      case "FinishedFlow": {
        // Pressed again while the page is on its way out.
        if (model.ending !== null) return $;
        const next = end(model, model.route, "finish", message.open);
        return $.set(next.model).run(...next.commands);
      }
    }
  };

  const subscriptions = (
    model: Session,
    owner: WalletScopeKey | null,
    input:
      | ((
          intake: Intake["Type"],
          source: Source["Type"],
          owner: WalletScopeKey
        ) => TransactionWorkflowInput)
      | null
  ) => {
    const { handoff, source, state, intake } = model;
    const running = handoff?._tag === "Running";
    return [
      Router.subscription(routes, model.route, (route) => ({
        _tag: "ChangedRoute" as const,
        route,
      })),
      running &&
        !model.failed &&
        intake !== null &&
        source !== null &&
        owner !== null &&
        owns(owner, model) &&
        input !== null &&
        Subscription.make("execution", executionId(handoff.id), (id) =>
          Stream.unwrap(
            Effect.map(TransactionExecutions, (executions) =>
              executions.run(id, input(intake, source, owner))
            )
          ).pipe(
            Stream.mapEffect((reported) =>
              finished(reported)
                ? Effect.map(DateTime.now, (at) =>
                    Message.ChangedWorkflow({ state: reported, at })
                  )
                : Effect.succeed(Message.ChangedWorkflow({ state: reported }))
            ),
            Stream.catch(() => Stream.make(Message.FailedExecution()))
          )
        ),
      running &&
        state !== null &&
        state.leaveGuarded &&
        Router.blocked("execution", (attempt) =>
          Message.RequestedLeave({ attempt })
        ),
      running &&
        pageOf(model.route) === "Steps" &&
        state !== null &&
        slowStepSubscription(
          state.current?.inFlight ? state.current.id : null,
          (stepId) => Message.WentSlow({ stepId })
        ),
    ];
  };

  /**
   * The page the flow shows, or shows while it leaves: the flow's own Review,
   * Steps and Complete, each given its header under a `trail`. Steps without
   * figures yet, and an Execution that can't start, look the same in every
   * flow. One status region outlives them, so what a page says as it changes
   * is announced, the change to Complete included.
   */
  const page = <M, Review, Steps, Complete>(
    h: Html.H<M | Message>,
    model: Session,
    {
      owner,
      stepsTestId,
      trail,
      translator,
      wallet,
      reviewKey = "Review",
      review,
      steps,
      complete,
    }: Readonly<{
      owner: WalletScopeKey | null;
      stepsTestId: string;
      /** The tab the pages lead back to; null, and the shell offers Back. */
      trail: TransactionFlowTrail | null;
      translator: Translator;
      wallet: NormalizedWalletState;
      /** Tells one Review from another that can replace it in place. */
      reviewKey?: string | undefined;
      review: (
        header: View.Input<M | Message>
      ) => FlowPageView<M | Message, Review>;
      steps: (
        shown: Readonly<{
          intake: Intake["Type"];
          source: Source["Type"];
          state: TransactionExecution;
          /** What `transactionFlowStepsPage` takes of the Session. */
          session: Readonly<{
            header: View.Input<M | Message>;
            execution: TransactionExecution;
            slowStepId: string | null;
            wallet: ReturnType<typeof signingWallet>;
            onRetry: Message;
            onExit: Message;
          }>;
          leave: Readonly<{ open: boolean; onLeave: Message; onStay: Message }>;
        }>
      ) => FlowPageView<M | Message, Steps>;
      complete: (
        shown: Readonly<{
          header: View.Input<M | Message>;
          intake: Intake["Type"];
          state: TransactionExecution;
          owner: WalletScopeKey;
        }>
      ) => FlowPageView<M | Message, Complete>;
    }>
  ) => {
    const { t } = translator;
    const { intake, source, state } = model;
    const shown = pageOf(model.shown);
    const header =
      trail !== null &&
      shown !== null &&
      TransactionFlowPageHeader(h, {
        trail,
        page: shown,
        back:
          shown === "Complete"
            ? { _tag: "FinishedFlow" as const }
            : Message.PressedBack(),
        translator,
      });
    // A failure and the wait for the first figures announce themselves.
    const silent = <R>(
      content: View.Content<M | Message, R>
    ): FlowPageView<M | Message, R> => ({ content, status: "" });
    const current = (): FlowPageView<
      M | Message,
      Review | Steps | Complete
    > => {
      if (shown === "Review") return review(header);
      if (shown === "Steps" && model.failed) {
        return silent(
          PageContainer(h, { testId: stepsTestId }).children(
            ErrorState(h, {
              title: t("transaction_steps.execution_unavailable.title"),
              body: t("transaction_steps.execution_unavailable.description"),
              action: {
                label: t("shared.continue"),
                onPress: Message.PressedLeaveUnavailable(),
              },
              fill: true,
            })
          )
        );
      }
      if (intake !== null && state !== null) {
        if (shown === "Complete" && owner !== null) {
          return complete({ header, intake, state, owner });
        }
        if (shown === "Steps" && source !== null) {
          return steps({
            intake,
            source,
            state,
            session: {
              header,
              execution: state,
              slowStepId: model.slowStep,
              wallet: signingWallet(wallet),
              onRetry: Message.PressedRetry(),
              onExit: Message.PressedBack(),
            },
            leave: {
              open: model.leaving !== null,
              onLeave: Message.ConfirmedLeave(),
              onStay: Message.CancelledLeave(),
            },
          });
        }
      }
      return silent(
        PageContainer(h, { testId: stepsTestId }).children(
          Stack(h, { align: "center", justify: "center", grow: true }).children(
            Spinner(h, { size: "lg", label: t("transaction_steps.starting") })
          )
        )
      );
    };
    const { content, status } = current();
    return Stack(h, { grow: true }).children(
      VisuallyHidden(h, { role: "status" }).children(status),
      PaneTransition(h, {
        pageKey: shown === "Review" ? reviewKey : (shown ?? ""),
        content,
      })
    );
  };

  return {
    component: Component.provide([RetryExecution.layer, EndFlow.layer]),
    fields,
    messages: {
      ChangedRoute: { route: routes },
      FinishedFlow: { open: Schema.optionalKey(routes) },
      ...messages,
    },
    owns,
    pageOf,
    open,
    handOff,
    leave,
    update,
    subscriptions,
    page,
  };
};
