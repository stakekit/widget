/**
 * The Flow Session of a Transaction Flow (spec §5, GLOSSARY): what the flow
 * component's Model holds from Review to Complete. Pure rules, shared by the
 * Yield and Borrow flows, each with its own intake and Handoff source.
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

/** A Flow Session: the intake, the Handoff, and the next Handoff's id. */
export type FlowSession<Intake, Source> = Readonly<{
  /** What Review previews; null when the flow was not given one. */
  intake: Intake | null;
  handoff: Handoff<Source> | null;
  nextHandoff: number;
}>;

/** A Session that starts at `intake`, with no Handoff. */
export const startFlowSession = <Intake, Source = never>(
  intake: Intake | null
): FlowSession<Intake, Source> => ({ intake, handoff: null, nextHandoff: 0 });

/** What arriving at a page does: the Session after it, and whether to leave the flow. */
export type Arrival<Intake, Source> = Readonly<{
  session: FlowSession<Intake, Source>;
  leave: boolean;
}>;

/**
 * Arriving at `page`. Review starts clean from the intake its route carries
 * (a Handoff still waiting, or an Execution left by going back, is gone);
 * Steps turns a Waiting Handoff Running, which starts the Execution; Steps
 * or Complete without a Handoff, or Review without an intake, has nothing
 * to show, so the flow leaves.
 */
export const arriveAt = <Intake, Source>(
  session: FlowSession<Intake, Source>,
  page: FlowPage,
  reviewIntake: Intake | null
): Arrival<Intake, Source> => {
  switch (page) {
    case "Review":
      return {
        session: { ...session, intake: reviewIntake, handoff: null },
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
      return { session, leave: session.handoff?._tag !== "Running" };
    case "Outside":
      return { session, leave: false };
  }
};

/**
 * Confirming Review: a `Waiting` Handoff of `source`, unless the Session
 * holds one already, which refuses the second confirmation (null).
 */
export const confirmHandoff = <Intake, Source>(
  session: FlowSession<Intake, Source>,
  source: Source
): FlowSession<Intake, Source> | null =>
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
export const releaseBlockedHandoff = <Intake, Source>(
  session: FlowSession<Intake, Source>,
  outcome: "navigated" | "blocked"
): FlowSession<Intake, Source> =>
  outcome === "blocked" && session.handoff?._tag === "Waiting"
    ? { ...session, handoff: null }
    : session;
