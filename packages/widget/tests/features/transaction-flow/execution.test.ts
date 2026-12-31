import { describe, expect, it, vi } from "@effect/vitest";
import { Context, Effect, Layer, PubSub, SubscriptionRef } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { WalletAddress } from "../../../src/domain/identity/identifiers";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import { makeTransactionFlowWorkflowAtoms } from "../../../src/features/transaction-flow/state/execution";
import { walletRuntime } from "../../../src/runtime/wallet-runtime";
import { ApplicationRouter } from "../../../src/services/navigation/application-router";
import { WidgetNavigation } from "../../../src/services/navigation/widget-navigation";
import {
  widgetRoutes,
  widgetYieldFlowRoutes,
} from "../../../src/services/navigation/widget-routes";
import { initializeTransactionWorkflow } from "../../../src/services/transaction-workflow/internal/model";
import {
  makeYieldTransactionWorkflowInput,
  type TransactionWorkflowState,
} from "../../../src/services/transaction-workflow/transaction-workflow-model";
import { yieldApiActionFixture } from "../../fixtures";

const signing: TransactionWorkflowState = {
  _tag: "Signing",
  context: initializeTransactionWorkflow(
    makeYieldTransactionWorkflowInput({
      action: yieldApiActionFixture(),
      inputToken: undefined,
      providersDetails: [],
      walletScope: new WalletScopeKey({
        address: WalletAddress.make("0xWallet"),
        network: "ethereum",
      }),
    })
  ).context,
};
const pages = widgetYieldFlowRoutes.Earn.at();

describe("Transaction flow Execution", () => {
  it.effect(
    "ends its workflow once the user left, while the leaving page still reads it",
    () =>
      Effect.gen(function* () {
        const services = yield* Layer.build(
          WidgetNavigation.layer(() => false).pipe(
            Layer.provideMerge(
              ApplicationRouter.layer([{ path: "*", Component: () => null }], {
                initialEntries: [pages.stepsPath],
              })
            )
          )
        );
        const registry = AtomRegistry.make({
          initialValues: [
            Atom.initialValue(
              walletRuntime.layer,
              Layer.succeedContext(services) as never
            ),
          ],
        });
        yield* Effect.addFinalizer(() => Effect.sync(() => registry.dispose()));
        const ended = vi.fn();
        const { executionStatusAtom, stateAtom, workflowAtom } =
          makeTransactionFlowWorkflowAtoms(
            // As the workflow service makes and ends one.
            Effect.acquireRelease(
              SubscriptionRef.make<TransactionWorkflowState>(signing),
              ({ pubsub }) =>
                PubSub.shutdown(pubsub).pipe(Effect.andThen(Effect.sync(ended)))
            ).pipe(
              Effect.map((state) => ({
                dispatch: () => Effect.void,
                states: SubscriptionRef.changes(state),
              }))
            ),
            { isFinished: () => false, label: "test", pages }
          );
        registry.mount(workflowAtom);
        registry.mount(executionStatusAtom);
        const running = () => AsyncResult.isSuccess(registry.get(stateAtom));
        yield* Effect.promise(() =>
          vi.waitFor(() => expect(running()).toBe(true))
        );
        const { router } = Context.get(services, ApplicationRouter);

        // Steps and Complete show the same Execution.
        yield* Effect.promise(() => router.navigate(pages.completePath));
        yield* Effect.yieldNow;
        expect(ended).not.toHaveBeenCalled();

        yield* Effect.promise(() =>
          router.navigate(widgetRoutes.activity.build())
        );
        yield* Effect.promise(() =>
          vi.waitFor(() => expect(ended).toHaveBeenCalledOnce())
        );
        // The page animating out keeps showing where the Execution stood.
        yield* Effect.promise(
          () => new Promise<void>((resolve) => setTimeout(resolve, 0))
        );
        expect(running()).toBe(true);
        expect(registry.get(executionStatusAtom)).toBe("Running");
      })
  );
});
