import { useAtomValue } from "@effect/atom-react";
import { HttpResponse, http } from "msw";
import type { DataRouter } from "react-router";
import { avalanche, mainnet } from "viem/chains";
import { userEvent } from "vitest/browser";

import { applicationRouterAtom } from "../../../../src/app/runtime/application-router";
import type { SKAppProps } from "../../../../src/public-api/react-types";
import {
  yieldApiActionDtoFixture,
  yieldApiTransactionDtoFixture,
} from "../../../fixtures";
import { yieldApiRoute } from "../../../mocks/api-routes";
import { returnToPage } from "../../../utils/return-to-page";
import {
  describe,
  expect,
  it,
  type TestWorker,
  vi,
} from "../../../utils/test-extend";
import { renderApp, rerenderApp } from "../../../utils/test-utils";
import { setup } from "../staking-flow/setup";

type ExternalProviders = NonNullable<SKAppProps["externalProviders"]>;

const propsWith = (externalProviders: ExternalProviders) => ({
  skProps: { apiKey: import.meta.env.VITE_API_KEY, externalProviders },
});

const address = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";
const externalId = "workspace:request-28";
const txHash = `0x${"ab".repeat(32)}`;
const transaction = yieldApiTransactionDtoFixture({
  externalId,
  externalStatus: "PENDING",
  id: "approval-step",
});
const action = yieldApiActionDtoFixture({
  address,
  transactions: [transaction],
});

const externalProviders = {
  type: "generic" as const,
  currentAddress: address,
  currentChain: mainnet.id,
  supportedChainIds: [mainnet.id],
  provider: {
    signMessage: async () => ({ type: "cancelled" }) as const,
    switchChain: async () => {},
    sendTransaction: vi.fn(async () => ({ type: "cancelled" }) as const),
  },
};

/** Hands the Widget's router to a test, for its history. */
const RouterProbe = ({
  capture,
}: {
  readonly capture: (router: DataRouter) => void;
}) => {
  capture(useAtomValue(applicationRouterAtom));
  return null;
};

/**
 * A host that holds the wallet's request, on Steps of the 0.1 AVAX stake it
 * holds it for: once `accepted`, and saved by Yield once `saved`. Yield
 * confirms the transaction once `confirm` is called.
 */
const stakeWithHeldRequest = async (
  worker: TestWorker,
  {
    accepted = Promise.resolve(),
    layout = "compact",
    saved = Promise.resolve(),
  }: {
    readonly accepted?: Promise<void>;
    readonly layout?: "compact" | "dashboard";
    readonly saved?: Promise<void>;
  } = {}
) => {
  const { enterAction, account } = await setup(worker);
  const step = enterAction.transactions[0];
  const request = yieldApiTransactionDtoFixture({
    id: step.id,
    network: step.network,
    externalId,
    externalStatus: "PENDING",
  });
  const pending = yieldApiActionDtoFixture({
    address: account,
    id: enterAction.id,
    yieldId: enterAction.integrationId,
    transactions: [request],
    status: "PROCESSING",
  });
  const sendTransaction = vi.fn(async () => {
    await accepted;
    return { type: "pending", externalId } as const;
  });
  const getTransactionStatus = vi.fn(
    async () =>
      ({
        status: "approved",
        url: "https://wallet.example/approval",
      }) as const
  );
  const registrations: Array<unknown> = [];
  const duplicateReports = vi.fn();
  let confirmed = false;
  worker.use(
    http.put(
      yieldApiRoute(`/v1/transactions/${step.id}/external`),
      async ({ request: input }) => {
        registrations.push(await input.json());
        await saved;
        return HttpResponse.json(request);
      }
    ),
    http.get(yieldApiRoute("/v1/actions"), () => {
      const items = registrations.length && !confirmed ? [pending] : [];
      return HttpResponse.json({
        items,
        limit: 20,
        offset: 0,
        total: items.length,
      });
    }),
    http.put(yieldApiRoute(`/v1/transactions/${step.id}/submit-hash`), () => {
      duplicateReports();
      return HttpResponse.error();
    }),
    http.get(yieldApiRoute(`/v1/transactions/${step.id}`), () =>
      HttpResponse.json(
        confirmed
          ? {
              ...request,
              externalStatus: "BROADCASTED",
              hash: txHash,
              status: "CONFIRMED",
            }
          : request
      )
    )
  );
  const probe: { router: DataRouter | null } = { router: null };
  const { skProps } = propsWith({
    ...externalProviders,
    currentChain: avalanche.id,
    supportedChainIds: [avalanche.id],
    provider: {
      ...externalProviders.provider,
      getTransactionStatus,
      sendTransaction,
    },
  });
  const app = await renderApp({
    skProps: {
      ...skProps,
      children: (
        <RouterProbe
          capture={(router) => {
            probe.router = router;
          }}
        />
      ),
      layout,
    },
  });
  if (layout === "compact") {
    await app.getByTestId("select-opportunity").click();
    await app
      .getByTestId("select-modal__container")
      .getByTestId(/^select-opportunity__item_avalanche-avax-liquid-staking/)
      .click();
  }
  await userEvent.click(app.getByTestId("number-input"));
  await userEvent.keyboard("0.1");
  await app.getByRole("button", { exact: true, name: "Stake" }).last().click();
  await app.getByRole("button", { exact: true, name: "Confirm" }).click();
  return {
    app,
    goBack: async () => probe.router?.navigate(-1),
    path: () => probe.router?.state.location.pathname,
    confirm: () => {
      confirmed = true;
    },
    duplicateReports,
    registrations,
    sendTransaction,
  };
};

type HeldStake = Awaited<ReturnType<typeof stakeWithHeldRequest>>;

/** Compact's header, or the Dashboard flow's breadcrumb. */
const pressBack = ({ app }: HeldStake) =>
  app.getByRole("button", { exact: true, name: "Back" }).click();
const pressFooter = (name: "Cancel" | "Leave") => (stake: HeldStake) =>
  stake.app.getByRole("button", { exact: true, name }).click();
const goBackInHistory = (stake: HeldStake) => stake.goBack();

/** The stake left for Earn, and no Review of it is left to go back to. */
const expectLeftForGood = async (stake: HeldStake) => {
  await expect.poll(stake.path).toBe("/");
  await expect.element(stake.app.getByTestId("number-input")).toBeVisible();
  await expect
    .element(stake.app.getByRole("alertdialog"))
    .not.toBeInTheDocument();
  await stake.goBack();
  expect(stake.path()).toBe("/");
  expect(stake.sendTransaction).toHaveBeenCalledTimes(1);
};

/** Yield lists the held action until its hash arrives; returns what it was sent. */
const listUntilBroadcast = (worker: TestWorker) => {
  const reports: Array<unknown> = [];
  worker.use(
    http.get(yieldApiRoute("/v1/actions"), ({ request }) => {
      const params = new URL(request.url).searchParams;
      const pending =
        params.get("pendingExternal") === "true" &&
        params.get("network") === "ethereum" &&
        params.get("address")?.toLowerCase() === address.toLowerCase() &&
        reports.length === 0;
      const items = pending ? [action] : [];
      return HttpResponse.json({
        items,
        limit: 20,
        offset: 0,
        total: items.length,
      });
    }),
    http.put(
      yieldApiRoute(`/v1/transactions/${transaction.id}/submit-hash`),
      async ({ request }) => {
        reports.push(await request.json());
        return HttpResponse.json({
          ...transaction,
          status: "BROADCASTED",
          externalStatus: "BROADCASTED",
          hash: txHash,
        });
      }
    )
  );
  return reports;
};

describe("External Transaction Requests", () => {
  it.for([
    ["compact", "the header's Back", pressBack],
    ["compact", "the footer's Leave", pressFooter("Leave")],
    ["compact", "history Back", goBackInHistory],
    ["dashboard", "the breadcrumb's Back", pressBack],
    ["dashboard", "the footer's Leave", pressFooter("Leave")],
    ["dashboard", "history Back", goBackInHistory],
  ] as const)(
    "leaves for Earn at once while the host holds the saved request, with no Review behind (%s, %s)",
    async ([layout, , leave], { worker }) => {
      const stake = await stakeWithHeldRequest(worker, { layout });
      await expect
        .element(
          stake.app.getByText(
            "The request is saved. You can leave and continue from Activity."
          )
        )
        .toBeVisible();

      await leave(stake);

      await expectLeftForGood(stake);
    }
  );

  it.for([
    ["compact", "the header's Back", pressBack],
    ["compact", "the footer's Cancel", pressFooter("Cancel")],
    ["dashboard", "the breadcrumb's Back", pressBack],
    ["dashboard", "the footer's Cancel", pressFooter("Cancel")],
  ] as const)(
    "leaves for Earn when the host accepted the request while the user was asked, with no Review behind (%s, %s)",
    async ([layout, , leave], { worker }) => {
      const accepted = Promise.withResolvers<void>();
      const saved = Promise.withResolvers<void>();
      const stake = await stakeWithHeldRequest(worker, {
        accepted: accepted.promise,
        layout,
        saved: saved.promise,
      });
      await expect.poll(() => stake.sendTransaction.mock.calls.length).toBe(1);
      await leave(stake);
      const dialog = stake.app.getByTestId("leave-confirmation");
      await expect.element(dialog).toBeVisible();

      accepted.resolve();
      await expect
        .element(
          stake.app.getByText("Keep this page open until the request is saved.")
        )
        .toBeInTheDocument();
      await dialog.getByRole("button", { exact: true, name: "Leave" }).click();

      await expectLeftForGood(stake);
      saved.resolve();
    }
  );

  it("finishes the same stake when the host reports directly after approval", async ({
    worker,
  }) => {
    const { app, confirm, duplicateReports, registrations, sendTransaction } =
      await stakeWithHeldRequest(worker);
    await expect
      .element(app.getByText("Approved. Waiting for your wallet to send it"))
      .toBeVisible();
    expect(registrations).toEqual([{ externalId, status: "PENDING" }]);
    await expect.element(app.getByText("Transaction status")).toBeVisible();
    await expect
      .element(
        app.getByText(
          "The request is saved. You can leave and continue from Activity."
        )
      )
      .toBeVisible();
    const walletLink = app.getByRole("link", {
      name: /^View the request in your wallet/,
    });
    await expect.element(walletLink).toBeVisible();
    const denied = vi.fn(async () => ({ status: "not_found" }) as const);
    await rerenderApp(
      app,
      propsWith({
        ...externalProviders,
        currentChain: avalanche.id,
        supportedChainIds: [avalanche.id],
        provider: {
          ...externalProviders.provider,
          getTransactionStatus: denied,
          sendTransaction,
        },
      })
    );
    returnToPage();
    await expect.poll(() => denied).toHaveBeenCalledWith(externalId);
    await expect.element(walletLink).not.toBeInTheDocument();
    confirm();
    returnToPage();
    await expect
      .element(app.getByText("Successfully staked 0.1 AVAX"))
      .toBeVisible();
    expect(duplicateReports).not.toHaveBeenCalled();
    expect(sendTransaction).toHaveBeenCalledTimes(1);
  });
  it("registers the hash a provider answers with after the host rendered another for the same wallet", async ({
    worker,
  }) => {
    const reports = listUntilBroadcast(worker);
    const held = Promise.withResolvers<{
      status: "broadcast";
      txHash: string;
    }>();
    const first = vi.fn(() => held.promise);
    const app = await renderApp(
      propsWith({
        ...externalProviders,
        provider: {
          ...externalProviders.provider,
          getTransactionStatus: first,
        },
      })
    );
    await expect.poll(() => first).toHaveBeenCalledWith(externalId);
    await rerenderApp(
      app,
      propsWith({
        ...externalProviders,
        provider: {
          ...externalProviders.provider,
          getTransactionStatus: async () => ({ status: "pending" }) as const,
        },
      })
    );
    held.resolve({ status: "broadcast", txHash });
    await expect.poll(() => reports).toEqual([{ hash: txHash }]);
  });

  it("waits through missing or denied lookups", async ({ worker }) => {
    const lookup = vi
      .fn<() => Promise<{ status: "rejected" | "not_found" }>>()
      .mockRejectedValueOnce(new Error("not authorized"))
      .mockResolvedValueOnce({ status: "not_found" })
      .mockResolvedValue({ status: "rejected" });
    const outcomes: Array<unknown> = [];
    worker.use(
      http.get(yieldApiRoute("/v1/actions"), () =>
        HttpResponse.json({ items: [action], total: 1, offset: 0, limit: 20 })
      ),
      http.put(
        yieldApiRoute(`/v1/transactions/${transaction.id}/:operation`),
        async ({ request }) => {
          outcomes.push(await request.json());
          return HttpResponse.json({
            ...transaction,
            externalStatus: "REJECTED",
          });
        }
      )
    );
    await renderApp(
      propsWith({
        ...externalProviders,
        provider: {
          ...externalProviders.provider,
          getTransactionStatus: lookup,
        },
      })
    );
    await expect.poll(() => lookup).toHaveBeenCalledWith(externalId);
    returnToPage();
    await expect.poll(() => lookup).toHaveBeenCalledTimes(2);
    expect(outcomes).toEqual([]);
    returnToPage();
    await expect
      .poll(() => outcomes)
      .toEqual([{ externalId, status: "REJECTED" }]);
  });

  it("registers a broadcast from another session without visiting Activity or prompting the wallet", async ({
    worker,
  }) => {
    const reports = listUntilBroadcast(worker);
    const getTransactionStatus = vi.fn(
      async () => ({ status: "broadcast", txHash }) as const
    );
    await renderApp(
      propsWith({
        ...externalProviders,
        provider: { ...externalProviders.provider, getTransactionStatus },
      })
    );
    await expect.poll(() => reports).toEqual([{ hash: txHash }]);
    expect(getTransactionStatus).toHaveBeenCalledWith(externalId);
    expect(externalProviders.provider.sendTransaction).not.toHaveBeenCalled();
  });
});
