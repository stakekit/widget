/**
 * The lifetime shared by the two Transaction Flows. The flow owns the Model
 * and the Subscriptions under one key; only the route destinations, intake,
 * workflow input and completion rule depend on which flow it is.
 */
import { DateTime, Effect, Schema, Stream } from "effect";
import {
  Command,
  type Component,
  Router,
  Subscription,
  UiSchema,
} from "effect/ui";

import {
  sameWalletScopeOwner,
  type WalletScopeKey,
  type WalletScopeOwner,
} from "../../../domain/wallet/wallet-scope.ts";
import { TransactionExecutions } from "../../../services/transaction-workflow/transaction-executions.ts";
import {
  getCurrentTransactionWorkflowTransaction,
  getTransactionStepProgress,
  isTransactionWorkflowLeaveGuarded,
  type TransactionWorkflowInput,
  type TransactionWorkflowState,
} from "../../../services/transaction-workflow/transaction-workflow-model.ts";
import { isHostExternalProvider } from "../../../services/wallet/external-provider-connector-id.ts";
import type { NormalizedWalletState } from "../../../services/wallet/wallet-state.ts";
import { getInFlightTransactionStepId } from "../../transaction-steps/index.ts";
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

/** A host's External Provider doesn't identify the wallet being asked. */
export const signingWallet = ({ connector }: NormalizedWalletState) => {
  if (connector === null || isHostExternalProvider(connector)) return null;
  return {
    name: connector.name,
    logo: typeof connector.icon === "string" ? connector.icon : undefined,
  };
};

/** Only the current transaction can be in flight. Planned Steps never sign. */
const inFlightStep = (state: TransactionWorkflowState) => {
  const current = getCurrentTransactionWorkflowTransaction(state.context);
  if (current === null) return null;
  return getInFlightTransactionStepId([
    {
      id: current.source.transaction.id,
      done: current.meta.done,
      phases: getTransactionStepProgress(state, current).phases,
    },
  ]);
};

export const makeFlowSession = <
  Routes extends Router.Routes,
  Intake extends Schema.Top,
  Source extends Schema.Top,
>({
  name,
  routes,
  intake: intakeSchema,
  source: sourceSchema,
  state: stateSchema,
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
  state: Schema.Codec<TransactionWorkflowState>;
  ownerOf: (intake: Intake["Type"]) => WalletScopeOwner;
  pageOf: (route: Routes["Type"]) => FlowPage;
  stepsOf: (route: Routes["Type"]) => Routes["Type"] | null;
  completeOf: (route: Routes["Type"]) => Routes["Type"] | null;
  finished: (state: TransactionWorkflowState) => boolean;
}>) => {
  const fields = {
    intake: Schema.NullOr(intakeSchema),
    handoff: Schema.NullOr(Handoff(sourceSchema)),
    nextHandoff: Schema.Number,
    state: Schema.NullOr(stateSchema),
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
      state: stateSchema,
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
            leaving:
              leaving !== null &&
              isTransactionWorkflowLeaveGuarded(message.state)
                ? leaving
                : null,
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
        isTransactionWorkflowLeaveGuarded(state) &&
        Router.blocked("execution", (attempt) =>
          Message.RequestedLeave({ attempt })
        ),
      running &&
        pageOf(model.route) === "Steps" &&
        state !== null &&
        slowStepSubscription(inFlightStep(state), (stepId) =>
          Message.WentSlow({ stepId })
        ),
    ];
  };

  return {
    fields,
    initial,
    messages,
    owns,
    arrive,
    handOff,
    update,
    subscriptions,
  };
};
