import { http, HttpResponse } from "msw";
import { page, userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { yieldApiRoute } from "../mocks/api-routes.ts";
import { setup } from "./staking-flow/setup.ts";
import { enableAnimations, mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

type Page = Readonly<{
  key: string | null;
  leaving: boolean;
  showsEarnForm: boolean;
  showsConfirm: boolean;
  transform: string;
}>;

/** Every animation frame until `stop`: the frame element and its pages. */
const recordFrames = (root: ParentNode) => {
  const frames: Array<{ frame: Element | null; pages: ReadonlyArray<Page> }> =
    [];
  const state = { recording: true };
  const onFrame = () => {
    frames.push({
      frame: root.querySelector("[data-sk-frame]"),
      pages: [...root.querySelectorAll("[data-page]")].map((page) => ({
        key: page.getAttribute("data-page"),
        leaving: page.hasAttribute("data-leaving"),
        showsEarnForm:
          page.querySelector('[data-testid="number-input"]') !== null,
        showsConfirm: [...page.querySelectorAll("button")].some(
          (button) => button.textContent?.trim() === "Confirm"
        ),
        transform: getComputedStyle(page).transform,
      })),
    });
    if (state.recording) requestAnimationFrame(onFrame);
  };
  requestAnimationFrame(onFrame);
  return {
    frames,
    stop: () => {
      state.recording = false;
    },
  };
};

const leavingPages = (
  frames: ReturnType<typeof recordFrames>["frames"],
  key: (page: string) => boolean
) =>
  frames.flatMap((frame) =>
    frame.pages.filter((page) => page.leaving && key(page.key ?? ""))
  );

/** The Widget with the AVAX amount typed on Earn, animations running. */
const earnWithAmount = async (
  worker: Parameters<typeof setup>[0],
  layout: "compact" | "dashboard"
) => {
  const { account, customConnectors } = await setup(worker);
  const app = await mountWidget({ layout }, { wallets: customConnectors });
  await expect
    .element(app.getByText(formatAddress(account)).first())
    .toBeInTheDocument();
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  enableAnimations();
  await expect
    .poll(() => matchMedia("(prefers-reduced-motion: reduce)").matches)
    .toBe(false);
  return app;
};

/** Waits until no page is leaving, then stops the recording. */
const settle = async (
  root: ParentNode,
  recording: ReturnType<typeof recordFrames>
) => {
  await expect
    .poll(() => root.querySelector("[data-leaving]"), { timeout: 3000 })
    .toBeNull();
  recording.stop();
};

describe("Page transitions", () => {
  it("Compact: Earn stays on screen while it leaves for Review, which enters after", async ({
    worker,
  }) => {
    const app = await earnWithAmount(worker, "compact");

    const recording = recordFrames(app.root);
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    await expect
      .element(app.getByRole("button", { exact: true, name: "Confirm" }))
      .toBeInTheDocument();
    await settle(app.root, recording);

    const leaving = leavingPages(recording.frames, (key) => key === "tabs");
    expect(leaving.length).toBeGreaterThan(0);
    // The leaving page keeps drawing Earn rather than going blank.
    expect(leaving.filter((page) => !page.showsEarnForm)).toEqual([]);
    // Review enters only once Earn has left.
    expect(
      recording.frames.filter(
        (frame) =>
          frame.pages.some((page) => page.leaving) &&
          frame.pages.some((page) => !page.leaving)
      )
    ).toEqual([]);
  });

  it("Compact: keeps the submission visible after a failed read and retries in place", async ({
    worker,
  }) => {
    const app = await earnWithAmount(worker, "compact");
    worker.use(
      http.get(
        yieldApiRoute("/v1/yields/avalanche-avax-liquid-staking"),
        () => HttpResponse.json({}),
        { once: true }
      )
    );
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    const review = app.getByTestId("yield-review");
    const confirm = review.getByRole("button", {
      name: "Confirm",
      exact: true,
    });
    await expect
      .element(
        review.getByText("We couldn’t load the yield details.", {
          exact: false,
        })
      )
      .toBeVisible();
    await expect
      .element(review.getByText("0.1 AVAX", { exact: true }))
      .toBeVisible();
    await expect.element(confirm).toBeDisabled();
    await userEvent.click(review.getByRole("button", { name: "Try again" }));
    await expect.element(confirm).toBeEnabled();
    await expect
      .element(review.getByText("0.1 AVAX", { exact: true }))
      .toBeVisible();
  });

  it("Compact: Back from Review leaves Review on screen and returns to Earn in place", async ({
    worker,
  }) => {
    const app = await earnWithAmount(worker, "compact");
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    await expect
      .element(app.getByRole("button", { exact: true, name: "Confirm" }))
      .toBeInTheDocument();
    await expect
      .poll(() => app.root.querySelector("[data-leaving]"))
      .toBeNull();
    const frame = app.root.querySelector("[data-sk-frame]");

    const recording = recordFrames(app.root);
    await userEvent.click(app.getByRole("button", { name: "Back" }));
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    await settle(app.root, recording);

    const leaving = leavingPages(recording.frames, (key) =>
      key.startsWith("flow:")
    );
    expect(leaving.length).toBeGreaterThan(0);
    expect(leaving.filter((page) => !page.showsConfirm)).toEqual([]);
    // The Widget did not remount: one frame throughout, Earn kept its amount.
    expect(
      recording.frames.filter((recorded) => recorded.frame !== frame)
    ).toEqual([]);
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
  });

  it("Dashboard: only the form leaves for Review and Back keeps the same collapsed About", async ({
    worker,
  }) => {
    await page.viewport(1280, 1000);
    const app = await earnWithAmount(worker, "dashboard");
    const about = app.getByTestId("yield-facts");
    await userEvent.click(about);
    await expect.element(about).toHaveAttribute("aria-expanded", "false");
    const trigger = about.element();
    const form = app.getByTestId("number-input").element();
    const details = app.getByRole("region", { name: "Details" }).element();
    const gate = Promise.withResolvers<void>();
    let previews = 0;
    worker.use(
      http.post(yieldApiRoute("/v1/actions/enter"), () => {
        previews += 1;
        return undefined;
      }),
      http.get(
        yieldApiRoute("/v1/yields/avalanche-avax-liquid-staking"),
        async () => {
          await gate.promise;
          return undefined;
        }
      )
    );
    const stillHere = () => {
      expect(app.getByRole("region", { name: "Details" }).element()).toBe(
        details
      );
      expect(about.element()).toBe(trigger);
      expect(trigger.getAttribute("aria-expanded")).toBe("false");
      expect(trigger.closest("[data-leaving]")).toBeNull();
    };

    const summary = app.getByTestId("yield-review");
    const confirm = summary.getByRole("button", {
      name: "Confirm",
      exact: true,
    });
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    try {
      await expect.poll(() => form.closest("[data-leaving]")).not.toBeNull();
      await expect
        .element(app.getByTestId("number-input"))
        .not.toBeInTheDocument();
      await expect
        .element(summary.getByRole("heading", { name: "Stake", exact: true }))
        .toBeVisible();
      await expect
        .element(summary.getByText("0.1 AVAX", { exact: true }))
        .toBeVisible();
      await expect
        .element(summary.getByText("Benqi Staked AVAX", { exact: false }))
        .toBeVisible();
      await expect
        .element(summary.getByRole("status"))
        .toHaveTextContent("Checking transaction details…");
      await expect
        .element(summary.getByText("Wallet signatures"))
        .toBeVisible();
      await expect
        .element(summary.getByText("Estimated gas fee"))
        .toBeVisible();
      await expect.element(confirm).toBeDisabled();
      expect(previews).toBe(0);
      stillHere();
    } finally {
      gate.resolve();
    }
    await expect.element(confirm).toBeEnabled();
    expect(previews).toBe(1);
    stillHere();

    const review = confirm.element();
    await userEvent.click(app.getByRole("button", { name: "Back" }));
    await expect.poll(() => review.closest("[data-leaving]")).not.toBeNull();
    await expect.element(app.getByTestId("number-input")).toHaveValue("0.1");
    stillHere();
    await page.viewport(800, 900);
  });

  it("Dashboard: a tab's page fades out still showing its content", async ({
    worker,
  }) => {
    const app = await earnWithAmount(worker, "dashboard");

    const recording = recordFrames(app.root);
    await userEvent.click(app.getByRole("tab", { name: "Manage" }));
    await expect
      .poll(() => app.root.querySelector('[data-page="manage"]'))
      .not.toBeNull();
    await settle(app.root, recording);

    const leaving = leavingPages(recording.frames, (key) =>
      key.startsWith("earn:")
    );
    expect(leaving.length).toBeGreaterThan(0);
    expect(leaving.filter((page) => !page.showsEarnForm)).toEqual([]);
    // A fade: the leaving page neither moves nor shrinks.
    expect(
      leaving
        .filter((page) => page.transform !== "none")
        .map((page) => page.transform)
    ).toEqual([]);
  });
});
