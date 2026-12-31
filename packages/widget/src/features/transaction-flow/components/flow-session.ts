/**
 * The lifetime shared by the two Transaction Flows. The flow owns the Model
 * and the Subscriptions under one key; only the route destinations, intake,
 * workflow input and completion rule depend on which flow it is.
 */
import { DateTime, Effect, Schema, Stream } from "effect";
import { Command, Component, Router, Subscription, UiSchema } from "effect/ui";

import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { TransactionExecution } from "../../../services/transaction-workflow/transaction-execution.ts";
import { TransactionExecutions } from "../../../services/transaction-workflow/transaction-executions.ts";
import type { TransactionWorkflowInput } from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { slowStepSubscription } from "../../transaction-steps/views.ts";
import {
  arriveAt,
  type FlowPage,
  type FlowSession,
  Handoff,
  initialSession,
} from "../model/flow-session.ts";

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

/** Compose one routed component with the Session and its Execution lifetime. */
export const defineTransactionFlow = <
  Routes extends Router.Routes,
  Intake extends Schema.Top,
  Source extends Schema.Top,
>({
  name,
  routes,
  intake: intakeSchema,
  source: sourceSchema,
  ownerOf,
  pageOf,
  stepsOf,
  completeOf,
  finished,
}: Readonly<{
  name: "borrow-flow" | "yield-flow";
  routes: Routes;
  intake: Intake;
  source: Source;
  ownerOf: (intake: Intake["Type"]) => WalletScopeOwner;
  pageOf: (route: Routes["Type"]) => FlowPage;
  stepsOf: (route: Routes["Type"]) => Routes["Type"] | null;
  completeOf: (route: Routes["Type"]) => Routes["Type"] | null;
  finished: (state: TransactionExecution) => boolean;
}>) => {
  const fields = {
    route: routes,
    intake: Schema.NullOr(intakeSchema),
    handoff: Schema.NullOr(Handoff(sourceSchema)),
    nextHandoff: Schema.Number,
    state: Schema.NullOr(TransactionExecution),
    failed: Schema.Boolean,
    slowStep: Schema.NullOr(Schema.String),
    leaving: Schema.NullOr(Router.Attempt),
    completedAt: Schema.NullOr(Schema.DateTimeUtc),
  };
  const initial = {
    ...initialSession,
    failed: false,
    slowStep: null,
    leaving: null,
    completedAt: null,
  };
  type Session = FlowSession<Intake["Type"], Source["Type"]> &
    Readonly<{
      route: Routes["Type"];
      failed: boolean;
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
    RequestedLeave: { attempt: Router.Attempt },
    ConfirmedLeave: {},
    CancelledLeave: {},
  };
  const Message = UiSchema.TaggedEnum(messages);
  const executionId = (id: number) => `${name}:${id}`;
  const owns = (owner: WalletScopeKey | null, model: Pick<Session, "intake">) =>
    model.intake === null ||
    (owner !== null && sameWalletScopeOwner(owner, ownerOf(model.intake)));

  const arrive = <Model extends Session>(
    model: Model,
    route: Routes["Type"],
    owner: WalletScopeKey | null,
    review: Intake["Type"] | null
  ) => {
    const page = pageOf(route);
    const arrived = arriveAt(model, page, review, finished);
    return {
      model: {
        ...model,
        route,
        intake: arrived.intake,
        handoff: arrived.handoff,
        state: arrived.state,
        slowStep: null,
        leaving: null,
        ...(page === "Review" ? { failed: false, completedAt: null } : {}),
      },
      leave: arrived.leave || !owns(owner, arrived),
    };
  };

  /** The Handoff and its navigation are issued in the same update. */
  const handOff = <Model extends Session>(
    model: Model,
    owner: WalletScopeKey | null,
    value: Source["Type"]
  ) => {
    if (
      model.handoff !== null ||
      model.intake === null ||
      !owns(owner, model)
    ) {
      return null;
    }
    const steps = stepsOf(model.route);
    if (steps === null) return null;
    return {
      model: {
        ...model,
        handoff: {
          _tag: "Waiting" as const,
          id: model.nextHandoff,
          source: value,
        },
        nextHandoff: model.nextHandoff + 1,
      },
      push: Router.push(routes, steps).pipe(
        Command.map((outcome) => Message.NavigatedToSteps({ outcome }))
      ),
    };
  };

  const update = <Model extends Session, R = never>(
    model: Model,
    owner: WalletScopeKey | null,
    message: typeof Message.Type,
    finish?: () => Command.Command<Component.Noop, R>
  ) => {
    const { handoff, leaving } = model;
    const unchanged = { model, command: null };
    switch (message._tag) {
      case "NavigatedToSteps":
        return message.outcome === "blocked" && handoff?._tag === "Waiting"
          ? { model: { ...model, handoff: null }, command: null }
          : unchanged;
      case "ChangedWorkflow": {
        if (handoff?._tag !== "Running") return unchanged;
        const complete = finished(message.state);
        const destination = complete ? completeOf(model.route) : null;
        return {
          model: {
            ...model,
            state: message.state,
            // A declined signature can make a held question irrelevant.
            leaving: message.state.leaveGuarded ? leaving : null,
            completedAt:
              model.completedAt ?? (complete ? (message.at ?? null) : null),
          },
          command:
            destination === null
              ? null
              : Router.replace(routes, destination).pipe(Command.asNoop),
        };
      }
      case "FailedExecution":
        return { model: { ...model, failed: true }, command: null };
      case "WentSlow":
        return { model: { ...model, slowStep: message.stepId }, command: null };
      case "PressedRetry":
        return handoff?._tag !== "Running"
          ? unchanged
          : {
              model,
              command: RetryExecution.make({
                id: executionId(handoff.id),
              }).pipe(Command.asNoop),
            };
      case "RequestedLeave":
        return owns(owner, model)
          ? { model: { ...model, leaving: message.attempt }, command: null }
          : {
              model: { ...model, handoff: null, state: null, leaving: null },
              command: Router.Retry.make({ attempt: message.attempt }).pipe(
                Command.asNoop
              ),
            };
      case "ConfirmedLeave":
        // Drop the block and the Execution before retrying. The last figures
        // remain available to a pane drawing its exit, not a live workflow.
        return leaving === null
          ? unchanged
          : {
              model: { ...model, handoff: null, leaving: null },
              command:
                finish === undefined
                  ? Router.Retry.make({ attempt: leaving }).pipe(Command.asNoop)
                  : finish(),
            };
      case "CancelledLeave":
        return { model: { ...model, leaving: null }, command: null };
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
    const { handoff, state, intake } = model;
    const running = handoff?._tag === "Running";
    return [
      Router.subscription(routes, model.route, (route) => ({
        _tag: "ChangedRoute" as const,
        route,
      })),
      running &&
        !model.failed &&
        intake !== null &&
        owner !== null &&
        owns(owner, model) &&
        input !== null &&
        Subscription.make("execution", executionId(handoff.id), (id) =>
          Stream.unwrap(
            Effect.map(TransactionExecutions, (executions) =>
              executions.run(id, input(intake, handoff.source, owner))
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

  return {
    component: Component.provide(RetryExecution.layer),
    fields,
    initial,
    messages: { ChangedRoute: { route: routes }, ...messages },
    owns,
    arrive,
    handOff,
    update,
    subscriptions,
  };
};
