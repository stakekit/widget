import { userEvent } from "vitest/browser";

import { formatAddress } from "../../src/shared/lib/general.ts";
import { setup } from "./staking-flow/setup.ts";
import { mountWidget } from "./support/mount-widget.ts";
import { describe, expect, it } from "./support/test-extend.ts";

type AmountRow = Readonly<{
  max: string | null | undefined;
  notes: ReadonlyArray<string>;
}>;

/** What the amount's Max and network-fee row shows, or `null` without Earn. */
const amountRow = (root: ParentNode): AmountRow | null => {
  const section = [
    ...root.querySelectorAll('[data-testid="stake-token-section"]'),
  ].find((element) => element.closest("[data-leaving]") === null);
  const panel = section?.parentElement;
  if (!panel) return null;
  return {
    max: panel.querySelector('[data-testid="stake-token-section-max-button"]')
      ?.textContent,
    notes: [...panel.querySelectorAll("span, p")]
      .map((element) => element.textContent ?? "")
      .filter((text) => /^(Network fee|Max leaves)/.test(text)),
  };
};

/** The row in every animation frame until `stop`. */
const recordRows = (root: ParentNode) => {
  const rows: Array<AmountRow | null> = [];
  const state = { recording: true };
  const onFrame = () => {
    rows.push(amountRow(root));
    if (state.recording) requestAnimationFrame(onFrame);
  };
  requestAnimationFrame(onFrame);
  return {
    /** The row in the first frame that drew Earn. */
    first: () => rows.find((row) => row !== null),
    stop: () => {
      state.recording = false;
    },
  };
};

/** Compact Earn with an amount typed and its Max and fee row filled in. */
const earnWithFees = async (worker: Parameters<typeof setup>[0]) => {
  const { account, customConnectors } = await setup(worker);
  const app = await mountWidget(
    { layout: "compact" },
    { wallets: customConnectors }
  );
  await expect
    .element(app.getByText(formatAddress(account)).first())
    .toBeInTheDocument();
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await expect
    .element(app.getByText(/^Network fee ≈/).first())
    .toBeInTheDocument();
  await expect
    .element(app.getByText(/^Max leaves/).first())
    .toBeInTheDocument();
  const row = amountRow(app.root);
  expect(row?.max).toBe("Max");
  return { app, row };
};

describe("Returning to Earn", () => {
  it("Compact: Back from Review shows the Max and network-fee row in its first frame", async ({
    worker,
  }) => {
    const { app, row } = await earnWithFees(worker);
    await userEvent.click(app.getByRole("button", { name: "Stake" }).last());
    await expect
      .element(app.getByRole("button", { exact: true, name: "Confirm" }))
      .toBeInTheDocument();

    const recording = recordRows(app.root);
    await userEvent.click(app.getByRole("button", { name: "Back" }));
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    recording.stop();

    expect(recording.first()).toEqual(row);
  });

  it("Compact: Earn → Activity → Earn shows the Max and network-fee row in its first frame", async ({
    worker,
  }) => {
    const { app, row } = await earnWithFees(worker);
    await app.getByRole("tab", { name: "Activity" }).click();
    await expect
      .element(app.getByRole("tab", { name: "Activity", selected: true }))
      .toBeInTheDocument();
    await expect.poll(() => amountRow(app.root), { timeout: 3000 }).toBeNull();

    const recording = recordRows(app.root);
    await app.getByRole("tab", { name: "Earn", exact: true }).click();
    await expect.element(app.getByTestId("number-input")).toBeInTheDocument();
    recording.stop();

    expect(recording.first()).toEqual(row);
  });
});
