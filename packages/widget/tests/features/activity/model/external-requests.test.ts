import { Cause, DateTime } from "effect";
/**
 * How Activity presents External Requests: where each stands in the host,
 * the host's unsuccessful outcomes apart from chain failures, and the
 * Pending filter.
 */
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import type { ActionTransaction } from "../../../../src/domain/earn/action-models";
import { ExternalRequest } from "../../../../src/domain/earn/external-request";
import {
  ExternalRequestId,
  TransactionHash,
  type TransactionId,
} from "../../../../src/domain/identity/identifiers";
import type { YieldActivityItem } from "../../../../src/features/activity/model/activity-action";
import { projectActivityActionDetails } from "../../../../src/features/activity/model/activity-action-details";
import { projectActivityActionListItem } from "../../../../src/features/activity/model/activity-action-list-item";
import {
  countExternalRequests,
  pendingExternalActions,
} from "../../../../src/features/activity/model/external-requests";
import { withPendingFilterOption } from "../../../../src/features/activity/model/filters";
import { projectActivityPageView } from "../../../../src/features/activity/model/page-view";
import type { ExternalProgress } from "../../../../src/services/external-requests/external-requests";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index";

const createdAt = DateTime.makeUnsafe("2026-08-01T10:00:00.000Z");
const presentationTime = {
  // A month on: past the seven days ordinary actions continue within.
  now: DateTime.makeUnsafe("2026-08-31T10:00:00.000Z"),
  timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
};
const hash = TransactionHash.make(`0x${"ab".repeat(32)}`);

const broadcastExternally = yieldApiTransactionFixture({
  id: "approval",
  stepIndex: 0,
  status: "CONFIRMED",
  hash,
  external: ExternalRequest.cases.Broadcast.make({
    id: ExternalRequestId.make("workspace:request-1"),
  }),
});
const nextStep = yieldApiTransactionFixture({
  id: "stake",
  stepIndex: 1,
  status: "CREATED",
  unsignedTransaction: "0xpayload",
});
const heldStep = yieldApiTransactionFixture({
  ...nextStep,
  external: ExternalRequest.cases.Pending.make({
    id: ExternalRequestId.make("workspace:request-2"),
  }),
});

const item = (
  transactions: ReadonlyArray<ActionTransaction>,
  status: "WAITING_FOR_NEXT" | "PROCESSING" | "FAILED" = "WAITING_FOR_NEXT"
): YieldActivityItem => ({
  _tag: "yield",
  actionData: yieldApiActionFixture({ createdAt, status, transactions }),
  validatorsData: [],
  walletScope: {} as never,
  yieldData: yieldApiYieldFixture(),
});

const progressOf = (
  entries: ReadonlyArray<readonly [TransactionId, ExternalProgress]>
) => new Map(entries);

const statusOf = (
  shown: YieldActivityItem,
  externalProgress = progressOf([])
) =>
  projectActivityActionListItem({
    action: shown,
    externalProgress,
    locale: "en-US",
    presentationTime,
  }).statusLabel;

describe("External Request status", () => {
  it("tells waiting for approval from waiting for broadcast", () => {
    const held = item([broadcastExternally, heldStep]);

    expect(statusOf(held)).toBe("awaiting_approval");
    expect(
      statusOf(held, progressOf([[heldStep.id, { approved: true }]]))
    ).toBe("awaiting_broadcast");
  });

  it("titles a stake the host holds, or ended, by what it was to do", () => {
    const titleOf = (shown: YieldActivityItem) =>
      projectActivityActionListItem({
        action: shown,
        locale: "en-US",
        presentationTime,
      }).title._tag;
    const rejected = yieldApiTransactionFixture({
      ...nextStep,
      status: "FAILED",
      external: ExternalRequest.cases.Ended.make({
        id: ExternalRequestId.make("workspace:request-2"),
        outcome: "REJECTED",
      }),
    });

    expect(titleOf(item([heldStep], "PROCESSING"))).toBe("deposit");
    expect(titleOf(item([rejected], "FAILED"))).toBe("deposit");
    expect(titleOf(item([broadcastExternally], "PROCESSING"))).toBe(
      "deposited"
    );
  });

  it("reads ready to continue past seven days after an External Request broadcast", () => {
    expect(statusOf(item([broadcastExternally, nextStep]))).toBe(
      "ready_to_continue"
    );
  });

  it("names the host's unsuccessful outcome rather than a chain failure", () => {
    const rejected = item(
      [
        broadcastExternally,
        yieldApiTransactionFixture({
          ...heldStep,
          status: "FAILED",
          error: "execution reverted",
          external: ExternalRequest.cases.Ended.make({
            id: ExternalRequestId.make("workspace:request-2"),
            outcome: "REJECTED",
          }),
        }),
      ],
      "FAILED"
    );

    expect(statusOf(rejected)).toBe("request_rejected");
    const details = projectActivityActionDetails({
      item: rejected,
      locale: "en-US",
      presentationTime,
    });
    expect(details.transactions[1]).toMatchObject({
      externalOutcome: "REJECTED",
      errorReason: null,
      status: "failed",
    });
    expect(details.canContinue).toBe(false);
  });

  it("keeps a skipped step skipped, whatever its request came to", () => {
    const { transactions } = projectActivityActionDetails({
      item: item([
        broadcastExternally,
        yieldApiTransactionFixture({
          ...heldStep,
          status: "SKIPPED",
          external: ExternalRequest.cases.Ended.make({
            id: ExternalRequestId.make("workspace:request-2"),
            outcome: "REJECTED",
          }),
        }),
      ]),
      locale: "en-US",
      presentationTime,
    });

    expect(transactions[1]).toMatchObject({
      externalOutcome: null,
      status: "skipped",
    });
  });

  it("shows the approvals and link the host shared for the request it holds", () => {
    const details = projectActivityActionDetails({
      externalProgress: progressOf([
        [
          heldStep.id,
          {
            approved: false,
            approvals: { received: 1, required: 2 },
            url: "https://wallet.example/requests/2",
          },
        ],
      ]),
      item: item([broadcastExternally, heldStep]),
      locale: "en-US",
      presentationTime,
    });

    expect(details.canContinue).toBe(false);
    expect(details.transactions[1]?.externalRequest).toEqual({
      approved: false,
      approvals: { received: 1, required: 2 },
      url: "https://wallet.example/requests/2",
    });
    expect(details.transactions[0]?.externalRequest).toBeNull();
  });
});

describe("Pending filter", () => {
  const held = item([broadcastExternally, heldStep]);
  const ready = item([broadcastExternally, nextStep]);
  const ended = item([broadcastExternally, nextStep], "FAILED");
  const snapshot = {
    actions: [held.actionData, ready.actionData, ended.actionData],
    progress: progressOf([]),
  };

  it("counts requests the host holds apart from actions ready to continue", () => {
    expect(countExternalRequests(snapshot, presentationTime.now)).toEqual({
      pending: 1,
      ready: 1,
      total: 2,
    });
    expect(pendingExternalActions(snapshot, presentationTime.now)).toEqual([
      held.actionData,
      ready.actionData,
    ]);
  });

  it("puts its chip after All, even when no category tells actions apart", () => {
    expect(
      withPendingFilterOption({ allCount: 3, options: [], pendingCount: 2 })
    ).toEqual([
      { count: 3, filter: "all" },
      { count: 2, filter: "pending" },
    ]);
    expect(
      withPendingFilterOption({
        allCount: 3,
        options: [
          { count: 3, filter: "all" },
          { count: 3, filter: "stake" },
        ],
        pendingCount: 0,
      })
    ).toEqual([
      { count: 3, filter: "all" },
      { count: 3, filter: "stake" },
    ]);
  });

  it("lists its actions at once, whatever the feed's state", () => {
    expect(
      projectActivityPageView({
        actionsResult: AsyncResult.failure(Cause.fail("down")),
        filterOptionsResult: AsyncResult.success([
          { count: 0, filter: "all" },
          { count: 2, filter: "pending" },
        ]),
        pendingActions: [held, ready],
        selectedFilter: "pending",
        walletStatus: "connected",
      })
    ).toMatchObject({
      actions: [held, ready],
      pagination: { status: "complete" },
      status: "ready",
      total: 2,
    });
  });
});
