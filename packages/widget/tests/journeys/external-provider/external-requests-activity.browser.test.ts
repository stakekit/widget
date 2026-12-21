/**
 * A host wallet that tracks its requests (`getTransactionStatus`): the
 * banner counts the wallet's External Requests, opens Activity's Pending
 * filter, and the original action continues from its details without
 * prompting the wallet for a request it still holds.
 */
import { HttpResponse, http } from "msw";
import { mainnet } from "viem/chains";

import {
  yieldApiActionDtoFixture,
  yieldApiTransactionDtoFixture,
} from "../../fixtures/index.ts";
import { yieldApiRoute } from "../../mocks/api-routes.ts";
import { mountWidget } from "../support/mount-widget.ts";
import {
  describe,
  expect,
  it,
  type TestWorker,
  vi,
} from "../support/test-extend.ts";

const address = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
const txHash = `0x${"ab".repeat(32)}`;
const requestUrl = "https://wallet.example/requests/held";

/** Long past the seven days ordinary actions continue within. */
const createdAt = "2026-01-01T10:00:00.000Z";

const broadcastApproval = (id: string) =>
  yieldApiTransactionDtoFixture({
    id,
    createdAt,
    stepIndex: 0,
    status: "CONFIRMED",
    type: "APPROVAL",
    hash: txHash,
    externalId: `workspace:${id}`,
    externalStatus: "BROADCASTED",
  });

const nextStep = yieldApiTransactionDtoFixture({
  id: "ready-stake",
  createdAt,
  stepIndex: 1,
  status: "CREATED",
  type: "STAKE",
  unsignedTransaction: JSON.stringify({
    from: address,
    gasLimit: "56572",
    value: "10000000000000000",
    to: "0x2b2c81e08f1af8835a78bb2a90ae924ace0ea4be",
    data: "0x5bcb2fc6",
    nonce: 122,
    type: 2,
    maxFeePerGas: "50000000000",
    maxPriorityFeePerGas: "0",
    chainId: mainnet.id,
  }),
});

/** The host holds its second step's request, approved but not broadcast. */
const held = yieldApiActionDtoFixture({
  id: "held-action",
  address,
  amount: "1",
  createdAt,
  status: "WAITING_FOR_NEXT",
  transactions: [
    broadcastApproval("held-approval"),
    yieldApiTransactionDtoFixture({
      id: "held-stake",
      createdAt,
      stepIndex: 1,
      status: "CREATED",
      type: "STAKE",
      unsignedTransaction: nextStep.unsignedTransaction,
      externalId: "workspace:held-stake",
      externalStatus: "PENDING",
    }),
  ],
});

/** Its first step's request broadcast; its next step waits to continue. */
const ready = yieldApiActionDtoFixture({
  id: "ready-action",
  address,
  amount: "2",
  createdAt,
  status: "WAITING_FOR_NEXT",
  transactions: [broadcastApproval("ready-approval"), nextStep],
});

/** The host rejected its second step's request. */
const rejected = yieldApiActionDtoFixture({
  id: "rejected-action",
  address,
  amount: "3",
  createdAt,
  status: "FAILED",
  transactions: [
    broadcastApproval("rejected-approval"),
    yieldApiTransactionDtoFixture({
      id: "rejected-stake",
      createdAt,
      stepIndex: 1,
      status: "FAILED",
      type: "STAKE",
      externalId: "workspace:rejected-stake",
      externalStatus: "REJECTED",
    }),
  ],
});

/** Yield answers the wallet's actions, its pending External Requests included. */
const answerActions = (
  worker: TestWorker,
  actions: ReadonlyArray<typeof held> = [held, ready]
) =>
  worker.use(
    http.get(yieldApiRoute("/v1/actions"), () =>
      HttpResponse.json({
        items: actions,
        limit: 20,
        offset: 0,
        total: actions.length,
      })
    ),
    http.get(yieldApiRoute("/v1/actions/:actionId"), ({ params }) => {
      const action = actions.find(({ id }) => id === params.actionId);
      return action === undefined
        ? HttpResponse.json({ message: "Not found" }, { status: 404 })
        : HttpResponse.json(action);
    })
  );

const mountTrackingHost = () => {
  const getTransactionStatus = vi.fn(async () => ({
    status: "approved" as const,
    approvals: { received: 2, required: 3 },
    url: requestUrl,
  }));
  const sendTransaction = vi.fn(
    async (_tx: unknown, _meta: { readonly txId: string }) =>
      ({ type: "cancelled" }) as const
  );
  const app = mountWidget({
    externalProviders: {
      type: "generic",
      currentAddress: address,
      currentChain: mainnet.id,
      supportedChainIds: [mainnet.id],
      provider: {
        signMessage: async () => ({ type: "cancelled" }) as const,
        switchChain: async () => {},
        sendTransaction,
        getTransactionStatus,
      },
    },
  });
  return { app, getTransactionStatus, sendTransaction };
};

const rows = (root: ParentNode) =>
  Array.from(
    root.querySelectorAll<HTMLElement>('[data-testid^="activity-list-item"]')
  );

describe("External Requests in Activity", () => {
  it("counts the wallet's requests and opens them filtered, without prompting the wallet", async ({
    worker,
  }) => {
    answerActions(worker);
    const {
      app: mounted,
      getTransactionStatus,
      sendTransaction,
    } = mountTrackingHost();
    const app = await mounted;

    const banner = app.getByTestId("external-requests-banner");
    await expect
      .poll(() => banner.query()?.textContent)
      .toBe(
        "2 wallet requests1 waiting in your wallet · 1 ready to continueView"
      );
    expect(getTransactionStatus).toHaveBeenCalledWith("workspace:held-stake");

    await banner.getByRole("button", { name: "View" }).click();
    await expect
      .element(app.getByRole("button", { name: /^Pending/, pressed: true }))
      .toBeVisible();
    await expect.poll(() => rows(app.root).length).toBe(2);
    const shown = rows(app.root).map((row) => row.textContent);
    expect(shown.some((text) => text?.includes("Waiting for broadcast"))).toBe(
      true
    );
    expect(shown.some((text) => text?.includes("Ready to continue"))).toBe(
      true
    );
    // The Pending filter shows the requests: the banner steps aside.
    await expect.element(banner).not.toBeInTheDocument();
    expect(sendTransaction).not.toHaveBeenCalled();
  });

  it("shows a held request's approvals and link, and continues the ready action's next step", async ({
    worker,
  }) => {
    answerActions(worker);
    const { app: mounted, sendTransaction } = mountTrackingHost();
    const app = await mounted;

    await app
      .getByTestId("external-requests-banner")
      .getByRole("button", { name: "View" })
      .click();
    await expect.poll(() => rows(app.root).length).toBe(2);

    // The held request: the host's progress, never a call to sign again.
    const heldRow = rows(app.root).find((row) =>
      row.textContent?.includes("Waiting for broadcast")
    );
    heldRow?.click();
    await expect
      .element(app.getByText("Approved, waiting for broadcast"))
      .toBeVisible();
    await expect.element(app.getByText("2 of 3 approvals")).toBeVisible();
    await expect
      .element(app.getByRole("button", { name: "Open request" }))
      .toBeVisible();
    await expect
      .element(app.getByRole("button", { exact: true, name: "Continue" }))
      .not.toBeInTheDocument();
    expect(sendTransaction).not.toHaveBeenCalled();

    // The ready action continues past seven days, from its next step.
    await app.getByRole("button", { name: "Back" }).click();
    await expect.poll(() => rows(app.root).length).toBe(2);
    rows(app.root)
      .find((row) => row.textContent?.includes("Ready to continue"))
      ?.click();
    await app.getByRole("button", { exact: true, name: "Continue" }).click();
    await expect.poll(() => sendTransaction.mock.calls.length).toBe(1);
    expect(sendTransaction.mock.calls[0]?.[1]).toMatchObject({
      txId: nextStep.id,
    });
  });

  it("shows the host's rejection in Activity apart from a chain failure", async ({
    worker,
  }) => {
    answerActions(worker, [rejected]);
    const { app: mounted } = mountTrackingHost();
    const app = await mounted;

    await app.getByRole("tab", { name: "Activity" }).click();
    await expect.poll(() => rows(app.root).length).toBe(1);
    expect(rows(app.root)[0]?.textContent).toContain("Request rejected");
    expect(app.getByTestId("external-requests-banner").query()).toBeNull();

    rows(app.root)[0]?.click();
    await expect
      .element(app.getByText("Rejected in your wallet"))
      .toBeVisible();
    await expect
      .element(app.getByText("The transaction failed on the network"))
      .not.toBeInTheDocument();
  });
});
