import { Effect, Latch } from "effect";

import type { WalletModal } from "../../wallet-modal.ts";
import type { RunWalletEffect } from "../runtime/effect-runner.ts";

export type SdkDialogOptions = Readonly<{
  runWalletEffect: RunWalletEffect;
  walletModal: WalletModal["Service"];
}>;

/**
 * Follows the elements matching `selector` that enter the page from now on,
 * for the Scope: `shown` is open while one is in the page, `gone` while none.
 */
const watchDialogs = (selector: string) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const shown = Latch.makeUnsafe(false);
      const gone = Latch.makeUnsafe(true);
      const dialogs = new Set<Element>();
      const observer = new MutationObserver((changes) => {
        for (const { addedNodes } of changes) {
          for (const node of addedNodes) {
            if (!(node instanceof Element)) continue;
            if (node.matches(selector)) dialogs.add(node);
            for (const dialog of node.querySelectorAll(selector)) {
              dialogs.add(dialog);
            }
          }
        }
        for (const dialog of dialogs) {
          if (!dialog.isConnected) dialogs.delete(dialog);
        }
        if (dialogs.size > 0) {
          gone.closeUnsafe();
          shown.openUnsafe();
        } else {
          shown.closeUnsafe();
          gone.openUnsafe();
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return { gone, observer, shown };
    }),
    ({ observer }) => Effect.sync(() => observer.disconnect())
  );

/**
 * Runs `connect` of a wallet SDK that draws its own dialogs in the page, which
 * an open dialog of the Widget would cover and take the presses of. The
 * Widget's step aside while the page has an element the SDK added meanwhile,
 * known by `selector`: not before, so a slow SDK leaves the picker in view,
 * nor once the user closed it. A failure the SDK explains in a dialog is
 * reported once the user closed that one. The end of the picker opening brings
 * the Widget's dialogs back, though the SDK's promise goes on.
 */
export const connectBesideSdkDialogs = <A>(
  { runWalletEffect, walletModal }: SdkDialogOptions,
  selector: string,
  connect: () => Promise<A>
): Promise<A> =>
  runWalletEffect(
    Effect.gen(function* () {
      const opening = yield* walletModal.connectOpen.opening;
      const { gone, shown } = yield* watchDialogs(selector);
      const stepAside = shown.await.pipe(
        Effect.andThen(walletModal.presentationOpen.hold),
        Effect.andThen(gone.await),
        Effect.scoped,
        Effect.forever
      );
      yield* Effect.forkScoped(opening.run(stepAside));
      const connecting = connect();
      const [answer] = yield* Effect.promise(() =>
        Promise.allSettled([connecting])
      );
      if (answer.status === "rejected") {
        yield* Effect.exit(opening.run(gone.await));
      }
      return { connecting };
    }).pipe(Effect.scoped)
  ).then(({ connecting }) => connecting);
