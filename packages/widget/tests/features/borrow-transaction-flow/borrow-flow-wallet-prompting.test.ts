/**
 * What the Borrow flow asks while the wallet holds its transaction (ported
 * from the old package's `borrow-execution-wallet-prompting.browser.test.tsx`):
 * the wallet named in the signature prompt, the Leave Confirmation before
 * Leave, Back or a disconnect would abandon it, and the browser's own
 * question before the page unloads. Plays from the Borrow page's form under
 * the real Transaction Workflow service and a scripted wallet.
 */
import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect } from "effect";
import { HtmlLocator } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { externalProviderConnectorId } from "../../../src/services/wallet/external-provider-connector-id.ts";
import { connectedWallet } from "../../support/wallet.ts";
import {
  borrowAmount,
  cancelled,
  collateralAmount,
  confirm,
  enterAmounts,
  reviewBorrow,
  scenario,
  steps,
} from "./flow-harness.ts";

const leaveSteps = Locator.inside(
  steps,
  HtmlLocator.role("button", { name: "Leave" })
);
const retry = HtmlLocator.role("button", { name: "Try again" });
const dialog = Locator.testId("leave-confirmation");
const stay = Locator.inside(
  dialog,
  HtmlLocator.role("button", { name: "Stay" })
);
const leave = Locator.inside(
  dialog,
  HtmlLocator.role("button", { name: "Leave" })
);
const prompt = Locator.testId("flow-steps-signature-prompt");

/** Fills the form with a borrow against WETH, then confirms its Review. */
const confirmBorrow = (
  play: Parameters<Parameters<typeof scenario>[2]>[0]["play"]
) =>
  Effect.gen(function* () {
    yield* play.type(collateralAmount, "1");
    yield* play.type(borrowAmount, "25");
    yield* play.click(reviewBorrow);
    yield* play.click(confirm);
    yield* play.expect(prompt).toHaveCount(1);
  });

/** Whether the browser would ask before `window` unloads. */
const asksBeforeUnload = (window: EventTarget) => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("Borrow flow: prompting while the wallet signs", () => {
  it.effect("asks to approve the transaction in the named wallet", () =>
    scenario([Effect.never], {}, ({ play }) =>
      Effect.gen(function* () {
        yield* confirmBorrow(play);
        yield* play
          .expect(prompt)
          .toHaveText(/Approve the Borrow transaction in Mock Connector/);
        // No gas is estimated before a borrow's steps run.
        yield* play.expect(Locator.testId("steps-details-gas")).toBeAbsent();
      })
    )
  );

  it.effect("names no wallet for the host's External Provider", () =>
    scenario(
      [Effect.never],
      {},
      ({ play }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);
          yield* play
            .expect(prompt)
            .toHaveText(/Approve the Borrow transaction in your wallet/);
          yield* play
            .expect(
              Locator.inside(
                prompt,
                Locator.text("External Provider", { exact: false })
              )
            )
            .toBeAbsent();
          yield* play
            .expect(Locator.inside(prompt, HtmlLocator.role("img")))
            .toBeAbsent();
        }),
      {
        connection: {
          ...connectedWallet(),
          connector: {
            id: externalProviderConnectorId,
            name: "External Provider",
            uid: "external",
          } as never,
        },
      }
    )
  );

  it.effect(
    "asks before leaving an open request, and stays or ends on the entry",
    () =>
      scenario([Effect.never], {}, ({ play, requests }) =>
        Effect.gen(function* () {
          yield* confirmBorrow(play);

          yield* play.click(leaveSteps);
          yield* play
            .expect(dialog)
            .toHaveText(/still open in your wallet and can still be approved/);
          yield* play.click(stay);
          yield* play.expect(dialog).toBeAbsent();
          yield* play.expect(steps).toHaveCount(1);

          yield* play.click(leaveSteps);
          yield* play.click(leave);
          yield* play.expect(enterAmounts).toHaveCount(1);
          yield* play.expect(confirm).toBeAbsent();
          assert.deepStrictEqual(yield* requests, ["tx-1"]);
        })
      )
  );

  it.effect(
    "drops a held question once the wallet declines, and asks anew after Retry",
    () =>
      Effect.gen(function* () {
        const declined = yield* Deferred.make<void>();
        yield* scenario(
          [
            Deferred.await(declined).pipe(Effect.andThen(cancelled)),
            Effect.never,
          ],
          {},
          ({ play, history, requests }) =>
            Effect.gen(function* () {
              yield* confirmBorrow(play);
              yield* TestHost.settle;

              history.go(-1);
              yield* play.expect(dialog).toHaveCount(1);

              // Nothing was signed, so the question no longer applies.
              yield* Deferred.succeed(declined, undefined);
              yield* play.expect(dialog).toBeAbsent();
              yield* play.expect(steps).toHaveCount(1);

              yield* play.click(retry);
              yield* play.expect(prompt).toHaveCount(1);
              assert.deepStrictEqual(yield* requests, ["tx-1", "tx-1"]);
              yield* play.expect(dialog).toBeAbsent();

              // A new navigation asks again, and Leave carries that one out.
              history.go(-1);
              yield* play.click(leave);
              yield* play.expect(enterAmounts).toHaveCount(1);
              yield* play.expect(confirm).toBeAbsent();
            })
        );
      })
  );

  it.effect("asks the browser before unloading only while signing", () => {
    const window = new EventTarget();
    return scenario(
      [Effect.never],
      {},
      ({ play }) =>
        Effect.gen(function* () {
          assert.isFalse(asksBeforeUnload(window));
          yield* confirmBorrow(play);
          yield* TestHost.settle;
          assert.isTrue(asksBeforeUnload(window));

          yield* play.click(leaveSteps);
          yield* play.click(leave);
          yield* play.expect(enterAmounts).toHaveCount(1);
          yield* TestHost.settle;
          assert.isFalse(asksBeforeUnload(window));
        }),
      { hostWindow: window }
    );
  });

  it.effect("asks before a disconnect from the account dialog ends Steps", () =>
    scenario(
      [Effect.never],
      {},
      ({ play, logouts }) =>
        Effect.gen(function* () {
          const disconnect = Locator.testId("wallet-account-disconnect");
          yield* confirmBorrow(play);
          yield* TestHost.settle;

          yield* play.click(Locator.testId("wallet-account-trigger"));
          yield* play.expect(disconnect).toHaveCount(1);
          yield* play.click(disconnect);
          yield* play
            .expect(dialog)
            .toHaveText(/still open in your wallet and can still be approved/);
          yield* play.click(stay);
          // Staying returns to the account dialog without disconnecting.
          yield* play.expect(dialog).toBeAbsent();
          yield* play.expect(disconnect).toHaveCount(1);
          assert.strictEqual(yield* logouts, 0);

          yield* play.click(disconnect);
          yield* play.click(leave);
          yield* TestHost.settle;
          assert.strictEqual(yield* logouts, 1);
        }),
      { accountPill: true }
    )
  );
});
