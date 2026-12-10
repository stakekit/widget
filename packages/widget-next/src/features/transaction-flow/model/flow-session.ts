/**
 * The Flow Session of a Transaction Flow (spec §5, GLOSSARY): what the flow
 * component's Model holds from Review to Complete. Pure rules, shared by the
 * Yield and Borrow flows, each with its own intake, Handoff source and
 * workflow state.
 */
import { Schema } from "effect";

/** A flow's pages; `Outside` is any route of another page. */
export type FlowPage = "Review" | "Steps" | "Complete" | "Outside";

/**
 * What Review hands Steps once confirmed: `Waiting` until Steps opens, then
 * `Running`, which is the Execution's lifetime. Its id keys the Execution,
 * so it starts once per Handoff.
 */
export const Handoff = <Source extends Schema.Top>(source: Source) =>
  Schema.Struct({
    _tag: Schema.Literals(["Waiting", "Running"]),
    id: Schema.Number,
    source,
  });

export type Handoff<Source> = Readonly<{
  _tag: "Waiting" | "Running";
  id: number;
  source: Source;
}>;

/**
 * A Flow Session: the intake, the Handoff, the next Handoff's id, and the
 * latest state of the Execution the Handoff runs.
 */
export type FlowSession<Intake, Source, State> = Readonly<{
  /** What Review previews; null when the flow was not given one. */
  intake: Intake | null;
  handoff: Handoff<Source> | null;
  nextHandoff: number;
  /** The running Execution's latest workflow state; null until it reports one. */
  state: State | null;
}>;

/** A Session that starts at `intake`, with no Handoff. */
export const startFlowSession = <Intake, Source = never, State = never>(
  intake: Intake | null
): FlowSession<Intake, Source, State> => ({
  intake,
  handoff: null,
  nextHandoff: 0,
  state: null,
});

/** What arriving at a page does: the Session after it, and whether to leave the flow. */
export type Arrival<Intake, Source, State> = Readonly<{
  session: FlowSession<Intake, Source, State>;
  leave: boolean;
}>;

/**
 * Arriving at `page`. Review starts clean from the intake its route carries
 * (a Handoff still waiting, or an Execution left by going back, is gone);
 * Steps turns a Waiting Handoff Running, which starts the Execution; Steps
 * without a Handoff, Complete without an Execution that `finished`, or
 * Review without an intake has nothing to show, so the flow leaves.
 */
export const arriveAt = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>,
  page: FlowPage,
  reviewIntake: Intake | null,
  finished: (state: State) => boolean
): Arrival<Intake, Source, State> => {
  switch (page) {
    case "Review":
      return {
        session: {
          ...session,
          intake: reviewIntake,
          handoff: null,
          state: null,
        },
        leave: reviewIntake === null,
      };
    case "Steps":
      return session.handoff === null
        ? { session, leave: true }
        : {
            session: {
              ...session,
              handoff: { ...session.handoff, _tag: "Running" },
            },
            leave: false,
          };
    case "Complete":
      return {
        session,
        leave:
          session.handoff?._tag !== "Running" ||
          session.state === null ||
          !finished(session.state),
      };
    case "Outside":
      return { session, leave: false };
  }
};

/**
 * Confirming Review: a `Waiting` Handoff of `source`, unless the Session
 * holds one already, which refuses the second confirmation (null).
 */
export const confirmHandoff = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>,
  source: Source
): FlowSession<Intake, Source, State> | null =>
  session.handoff !== null
    ? null
    : {
        ...session,
        handoff: { _tag: "Waiting", id: session.nextHandoff, source },
        nextHandoff: session.nextHandoff + 1,
      };

/**
 * Steps never opened (its navigation was blocked): the Waiting Handoff is
 * released, so confirming again hands off anew.
 */
export const releaseBlockedHandoff = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>,
  outcome: "navigated" | "blocked"
): FlowSession<Intake, Source, State> =>
  outcome === "blocked" && session.handoff?._tag === "Waiting"
    ? { ...session, handoff: null }
    : session;

/**
 * The running Execution reported `state`: the Session holds it, and Steps
 * moves on to Complete once it `finished` (`complete`).
 */
export const reportWorkflow = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>,
  state: State,
  finished: (state: State) => boolean
): Readonly<{
  session: FlowSession<Intake, Source, State>;
  complete: boolean;
}> =>
  session.handoff?._tag === "Running"
    ? { session: { ...session, state }, complete: finished(state) }
    : { session, complete: false };

/**
 * Leaving would abandon work under way: an Execution runs and its state is
 * leave-guarded. Navigations away ask first (Leave Confirmation).
 */
export const isLeaveGuarded = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>,
  guarded: (state: State) => boolean
): boolean =>
  session.handoff?._tag === "Running" &&
  session.state !== null &&
  guarded(session.state);

/**
 * The navigation the Leave Confirmation holds, `attempt`, while leaving
 * would abandon work under way. Once it no longer would (the wallet declined
 * before anything was signed), the question no longer applies and is
 * dropped, not carried out: the user navigates again, unasked.
 */
export const heldLeave = <Intake, Source, State, Attempt>(
  session: FlowSession<Intake, Source, State>,
  attempt: Attempt | null,
  guarded: (state: State) => boolean
): Attempt | null => (isLeaveGuarded(session, guarded) ? attempt : null);

/**
 * The user chose to leave: the Execution ends (its Subscription goes with
 * the Handoff) and the block with it, before the navigation runs again.
 */
export const endExecution = <Intake, Source, State>(
  session: FlowSession<Intake, Source, State>
): FlowSession<Intake, Source, State> => ({
  ...session,
  handoff: null,
  state: null,
});
