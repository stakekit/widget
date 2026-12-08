import { Data, Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { isRedelegation } from "../../../../domain/action/pending-action";
import type { PendingAction } from "../../../../domain/earn/action-models";
import type { EarnBalance } from "../../../../domain/earn/balance";
import type { EarnValidator } from "../../../../domain/earn/validator";
import type { YieldId } from "../../../../domain/identity/identifiers";
import type { BalanceDataKey } from "../../../../domain/portfolio/positions";
import { walletScopeOwnerKey } from "../../../../domain/wallet/wallet-scope";
import { appRuntime } from "../../../../runtime/app-runtime";
import { makeScopedEffectAtom } from "../../../../runtime/scoped-effect-atom";
import { TrackingService } from "../../../../services/tracking/tracking-service";
import {
  YieldSummaryKey,
  yieldSummaryAtom,
} from "../../../yield-summary/index";
import {
  makeManageIntake,
  startYieldTransactionFlowAtom,
} from "../../../yield-transaction-flow/index";
import {
  closedPendingActionModalState,
  closePendingActionModal,
  makeAutomaticPendingActionModalState,
  makePendingActionModalStore,
  openPendingActionModal,
  type PendingActionModalState,
  type PendingActionModalStore,
  type PendingActionSubmissionReceipt,
  type PendingActionTelemetry,
  type PositionPendingActionCommand,
  pendingActionNeedsValidatorSelection,
  reconcilePendingActionModalReceipt,
  resolvePositionPendingActionDecision,
  togglePendingActionValidator,
} from "../../model/flow-actions";
import {
  PositionDetailsExitResourcesKey,
  setPositionDetailsValidatorSearchAtom,
} from "../exit-resources";
import type { PositionDetailsWorkflowKey } from "../workflow";
import { positionDetailsFlowFactsAtom } from "./facts";

class PendingActionModalKey extends Data.Class<{
  readonly balanceId: BalanceDataKey | null;
  readonly integrationId: YieldId | null;
  readonly owner: ReturnType<typeof walletScopeOwnerKey>;
  readonly pendingActionType: PositionDetailsWorkflowKey["pendingActionType"];
}> {}

const getPendingActionModalKey = (key: PositionDetailsWorkflowKey) =>
  new PendingActionModalKey({
    balanceId: key.balanceId,
    integrationId: key.integrationId,
    owner: walletScopeOwnerKey(key.scope),
    pendingActionType: key.pendingActionType,
  });

const pendingActionModalStoreAtom = Atom.family((_key: PendingActionModalKey) =>
  Atom.make<PendingActionModalStore>(makePendingActionModalStore()).pipe(
    Atom.withLabel("positionDetailsPendingActionModalStoreAtom")
  )
);

type ReadAtom = <A>(atom: Atom.Atom<A>) => A;

const getAutomaticPendingActionModalState = (
  get: ReadAtom,
  key: PositionDetailsWorkflowKey
): PendingActionModalState => {
  if (!key.pendingActionType) return closedPendingActionModalState;
  const offer = get(
    positionDetailsFlowFactsAtom(key)
  ).workflow.pendingActionOffers.find(
    (candidate) =>
      candidate.pendingAction.type === key.pendingActionType &&
      pendingActionNeedsValidatorSelection(candidate.pendingAction)
  );
  return offer
    ? makeAutomaticPendingActionModalState({
        pendingAction: offer.pendingAction,
        yieldBalance: offer.yieldBalance,
      })
    : closedPendingActionModalState;
};

// A choice the flow rejects closes the sheet; one the flow starts leaves it
// open until the flow's Review replaces the page (`sheetMount`), so the
// page never shows between them.
const getPendingActionSubmissionReceipt = (
  get: ReadAtom,
  key: PositionDetailsWorkflowKey
): PendingActionSubmissionReceipt | null =>
  get(runPositionPendingActionAtom(key)).pipe(
    AsyncResult.value,
    Option.flatMap((outcome) =>
      outcome._tag === "Rejected" && outcome.attemptId
        ? Option.some({ attemptId: outcome.attemptId })
        : Option.none()
    ),
    Option.getOrNull
  );

const pendingActionModalCandidateAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.make((get) => {
      const store = get(
        pendingActionModalStoreAtom(getPendingActionModalKey(key))
      );
      return store.explicit
        ? store.state
        : getAutomaticPendingActionModalState(get, key);
    }).pipe(Atom.withLabel("positionDetailsPendingActionModalCandidateAtom"))
);

const positionPendingActionModalViewAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.make((get) => {
      const store = get(
        pendingActionModalStoreAtom(getPendingActionModalKey(key))
      );
      const state = get(pendingActionModalCandidateAtom(key));
      return reconcilePendingActionModalReceipt({
        receipt: getPendingActionSubmissionReceipt(get, key),
        store: { ...store, state },
      }).state;
    }).pipe(Atom.withLabel("positionPendingActionModalViewAtom"))
);

const closePositionPendingActionModalAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.fnSync((_input: undefined, context) =>
      context.set(
        pendingActionModalStoreAtom(getPendingActionModalKey(key)),
        closePendingActionModal(
          context(pendingActionModalStoreAtom(getPendingActionModalKey(key)))
        )
      )
    )
);

/**
 * Mounted while the sheet is on screen: when the page holding it goes, as
 * when a started flow's Review replaces it, the sheet closes with it, and
 * its search clears, so the page does not open on either again.
 */
const positionPendingActionSheetMountAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    makeScopedEffectAtom({
      acquire: () =>
        AtomRegistry.AtomRegistry.use((registry) =>
          Effect.addFinalizer(() =>
            Effect.sync(() => {
              registry.update(
                pendingActionModalStoreAtom(getPendingActionModalKey(key)),
                closePendingActionModal
              );
              registry.set(
                setPositionDetailsValidatorSearchAtom(
                  new PositionDetailsExitResourcesKey({
                    yieldId: key.integrationId,
                  })
                ),
                ""
              );
            })
          )
        ),
      label: "positionPendingActionSheetMount",
      makeValue: () => undefined,
      runtime: appRuntime,
    })
);

const openPositionPendingActionModalAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.fnSync(
      (
        input: {
          readonly pendingAction: PendingAction;
          readonly yieldBalance: EarnBalance;
        },
        context
      ) => {
        const storeAtom = pendingActionModalStoreAtom(
          getPendingActionModalKey(key)
        );
        context.set(
          storeAtom,
          openPendingActionModal({ input, store: context(storeAtom) })
        );
      }
    )
);

const togglePositionPendingActionValidatorAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.fnSync((validator: EarnValidator, context) => {
      const storeAtom = pendingActionModalStoreAtom(
        getPendingActionModalKey(key)
      );
      const store = context(storeAtom);
      const state = context(pendingActionModalCandidateAtom(key));
      context.set(
        storeAtom,
        togglePendingActionValidator({
          store: { ...store, explicit: true, state },
          validator,
        })
      );
    })
);

type PositionPendingActionOutcome =
  | Readonly<{ readonly _tag: "Opened" }>
  | Readonly<{
      readonly _tag: "Rejected";
      readonly attemptId: PendingActionSubmissionReceipt["attemptId"] | null;
      readonly reason: "RejectedOwner";
    }>
  | Readonly<{
      readonly _tag: "Started";
      readonly attemptId: PendingActionSubmissionReceipt["attemptId"] | null;
    }>
  | Readonly<{ readonly _tag: "Unavailable" }>;

const trackPendingAction = (telemetry: PendingActionTelemetry) =>
  TrackingService.use((tracking) => {
    switch (telemetry._tag) {
      case "PendingActionClicked":
        return tracking.trackEvent("pendingActionClicked", {
          type: telemetry.pendingActionType,
          yieldId: telemetry.yieldId,
        });
      case "ValidatorsSubmitted":
        return tracking.trackEvent("validatorsSubmitted", {
          type: telemetry.pendingActionType,
          validators: telemetry.validators,
          yieldId: telemetry.yieldId,
        });
    }
  });

const runPositionPendingActionAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    appRuntime
      .fn((command: PositionPendingActionCommand, context) => {
        const facts = context(positionDetailsFlowFactsAtom(key));
        const modal = context(pendingActionModalCandidateAtom(key));
        const decision = resolvePositionPendingActionDecision({
          canMount: Boolean(key.integrationId && key.balanceId),
          command,
          integration: facts.integration,
          modal,
          pendingActionOffers: facts.workflow.pendingActionOffers,
          pendingActionsState: facts.workflow.pendingActions,
          wallet:
            facts.wallet.status === "connected"
              ? {
                  additionalAddresses: facts.wallet.additionalAddresses,
                  address: facts.wallet.address,
                }
              : null,
        });
        const tracking =
          "telemetry" in decision && decision.telemetry
            ? trackPendingAction(decision.telemetry)
            : Effect.void;

        if (decision._tag === "Open") {
          const storeAtom = pendingActionModalStoreAtom(
            getPendingActionModalKey(key)
          );
          context.set(
            storeAtom,
            openPendingActionModal({
              input: decision.input,
              store: context(storeAtom),
            })
          );
          return tracking.pipe(
            Effect.as<PositionPendingActionOutcome>({ _tag: "Opened" })
          );
        }

        if (
          decision._tag === "Unavailable" ||
          !key.integrationId ||
          !key.balanceId
        ) {
          // The sheet's choice starts nothing, so nothing else closes it.
          if (command._tag === "SubmitValidators") {
            const storeAtom = pendingActionModalStoreAtom(
              getPendingActionModalKey(key)
            );
            context.set(storeAtom, closePendingActionModal(context(storeAtom)));
          }
          return tracking.pipe(
            Effect.as<PositionPendingActionOutcome>({ _tag: "Unavailable" })
          );
        }

        // A Redelegation's Review names the validators it moves to.
        const redelegatesTo =
          isRedelegation(
            decision.selection.pendingAction.type,
            decision.selection.yieldBalance.type
          ) && decision.selection.chosenValidators.length > 0
            ? (context(
                yieldSummaryAtom(
                  new YieldSummaryKey({
                    validators: decision.selection.chosenValidators,
                    yield: decision.prepared.integrationData,
                  })
                )
              ).providers ?? [])
            : [];
        const start = context
          .setResult(startYieldTransactionFlowAtom, {
            intake: makeManageIntake({
              balance: decision.selection.yieldBalance,
              pendingActionType: decision.selection.pendingAction.type,
              prepared: decision.prepared,
              providersDetails: facts.providers,
              redelegatesTo,
              walletScope: key.scope,
            }),
            mount: {
              _tag: "PositionManage",
              balanceId: key.balanceId,
              integrationId: key.integrationId,
            },
          })
          .pipe(
            Effect.map((outcome): PositionPendingActionOutcome =>
              outcome._tag === "Started"
                ? { _tag: "Started", attemptId: decision.attemptId }
                : {
                    _tag: "Rejected",
                    attemptId: decision.attemptId,
                    reason: outcome._tag,
                  }
            )
          );
        const bestEffortTracking = Effect.exit(tracking).pipe(
          Effect.andThen(Effect.never)
        );
        return Effect.raceFirst(start, bestEffortTracking);
      })
      .pipe(Atom.withLabel("runPositionPendingActionAtom"))
);

// From a choice until Review replaces the page the sheet stays open, but a
// further choice would start the flow again, so the sheet ignores choices
// while the open attempt's start runs or has started. A failed start leaves
// the sheet open to choose again.
const positionPendingActionStartingAtom = Atom.family(
  (key: PositionDetailsWorkflowKey) =>
    Atom.make((get) => {
      const run = get(runPositionPendingActionAtom(key));
      if (run.waiting) return true;
      const { attemptId } = get(positionPendingActionModalViewAtom(key));
      return (
        attemptId !== null &&
        run.pipe(
          AsyncResult.value,
          Option.exists(
            (outcome) =>
              outcome._tag === "Started" && outcome.attemptId === attemptId
          )
        )
      );
    }).pipe(Atom.withLabel("positionPendingActionStartingAtom"))
);

export const positionDetailsPendingActions = {
  closeModal: closePositionPendingActionModalAtom,
  modalView: positionPendingActionModalViewAtom,
  openModal: openPositionPendingActionModalAtom,
  run: runPositionPendingActionAtom,
  sheetMount: positionPendingActionSheetMountAtom,
  starting: positionPendingActionStartingAtom,
  toggleValidator: togglePositionPendingActionValidatorAtom,
} as const;
