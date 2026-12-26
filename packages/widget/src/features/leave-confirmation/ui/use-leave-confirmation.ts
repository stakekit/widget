import { useAtomMount, useAtomValue } from "@effect/atom-react";
import { useEffect, useRef, useState } from "react";
import { type Blocker, useBlocker } from "react-router";

import {
  isWidgetPath,
  type WidgetPath,
} from "../../../services/navigation/widget-routes";
import {
  beforeUnloadLeaveGuardAtom,
  leaveGuardedAtom,
} from "../state/leave-guarded";

export type LeaveConfirmationDialogProps = Readonly<{
  readonly onLeave: () => void;
  readonly onStay: () => void;
  readonly open: boolean;
  /** The Execution's action continues from Activity once the user leaves. */
  readonly resumable: boolean;
}>;

type HeldLeave = Readonly<{ readonly leave: () => void }>;

/** A leave action held until the user answers, while one needs asking. */
const useHeldLeave = () => {
  const guarded = useAtomValue(leaveGuardedAtom);
  const [held, setHeld] = useState<HeldLeave | null>(null);
  // Once nothing is guarded the question no longer applies; the user acts again.
  if (!guarded && held) setHeld(null);

  return {
    /** Runs `leave` at once when nothing is guarded; otherwise asks first. */
    confirm: (leave: () => void) => {
      if (guarded) setHeld({ leave });
      else leave();
    },
    guarded,
    held,
    release: () => setHeld(null),
  };
};

/**
 * Asks for a Leave Confirmation before a user action, such as a wallet
 * disconnect or switch, would end a leave-guarded Execution.
 */
export const useLeaveConfirmation = () => {
  const { confirm, held, release } = useHeldLeave();

  return {
    confirm,
    dialog: {
      onLeave: () => {
        release();
        held?.leave();
      },
      onStay: release,
      open: held !== null,
      // A wallet or header control cannot tell which Execution it would end.
      resumable: false,
    } satisfies LeaveConfirmationDialogProps,
    /** A held action waits for the user's answer. */
    pending: held !== null,
  };
};

/**
 * Steps' Leave Confirmation: asks before any navigation away from Steps, and
 * before the page unloads, while its Execution is leave-guarded. Moving on to
 * `completePath` never asks. `confirm` asks before Steps' own exit, so
 * leaving asks once. `resumable` says the action can be finished later from
 * Activity. With an `exit`, going back leaves through it, and so does a leave
 * asked about before there was one: the Review Steps came from would send
 * again what a host already holds.
 */
export const useExecutionLeaveConfirmation = (
  completePath: WidgetPath,
  {
    exit,
    resumable,
  }: { readonly exit: (() => void) | null; readonly resumable: boolean }
) => {
  const { confirm, guarded, held, release } = useHeldLeave();
  useAtomMount(beforeUnloadLeaveGuardAtom);
  // Once the user chose to leave, this page never holds a navigation again,
  // even while it still animates out.
  const leaving = useRef(false);
  // Whether the navigation held now goes back, and needs no question first.
  const goesBack = useRef(false);
  const exitsAtOnce = useRef(false);
  const blocker = useBlocker(
    ({ currentLocation, historyAction, nextLocation }) => {
      if (
        leaving.current ||
        nextLocation.pathname === currentLocation.pathname ||
        isWidgetPath(nextLocation.pathname, completePath)
      ) {
        return false;
      }
      goesBack.current = historyAction === "POP";
      exitsAtOnce.current = goesBack.current && exit !== null && !guarded;
      return guarded || exitsAtOnce.current;
    }
  );
  useEffect(() => {
    if (blocker.state !== "blocked" || !exitsAtOnce.current || !exit) return;
    leaving.current = true;
    blocker.reset();
    exit();
  }, [blocker, exit]);
  // Each blocked attempt is a new Blocker; the same history entry is not.
  const heldNavigation = blocker.state === "blocked" ? blocker : null;
  // A navigation held while work was under way that no longer needs asking is
  // dropped, not asked again; the router clears it on the next navigation.
  const [droppedNavigation, setDroppedNavigation] = useState<Blocker | null>(
    null
  );
  if (!guarded && heldNavigation && heldNavigation !== droppedNavigation) {
    setDroppedNavigation(heldNavigation);
  }
  const asking =
    heldNavigation !== null && heldNavigation !== droppedNavigation;

  return {
    /** Leaves by `leave`, whose own way back through history is never held. */
    confirm: (leave: () => void) =>
      confirm(() => {
        leaving.current = true;
        leave();
      }),
    dialog: {
      onLeave: () => {
        leaving.current = true;
        release();
        if (!asking) {
          (exit ?? held?.leave)?.();
        } else if (goesBack.current && exit) {
          blocker.reset?.();
          exit();
        } else {
          blocker.proceed?.();
        }
      },
      onStay: () => {
        release();
        if (asking) blocker.reset?.();
      },
      // Both questions are cleared during render once nothing is guarded.
      open: asking || held !== null,
      resumable,
    } satisfies LeaveConfirmationDialogProps,
  };
};
