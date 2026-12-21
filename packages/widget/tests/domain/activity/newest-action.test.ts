import { describe, expect, it } from "vitest";

import { newestYieldAction } from "../../../src/domain/activity/newest-action.ts";
import type {
  ActionTransaction,
  YieldAction,
} from "../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../src/domain/earn/external-request.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
} from "../../fixtures/index.ts";

const { Broadcast, Ended, Pending } = ExternalRequest.cases;
const request = { id: "workspace:request-1" };

type Step = Partial<Pick<ActionTransaction, "external" | "status">>;

/** One read of the same Yield Action, its steps in order. */
const read = (
  status: YieldAction["status"],
  ...steps: ReadonlyArray<Step>
): YieldAction =>
  yieldApiActionFixture({
    id: "action",
    status,
    transactions: steps.map((step, stepIndex) =>
      yieldApiTransactionFixture({
        id: `step-${stepIndex}`,
        stepIndex,
        status: "CREATED",
        external: null,
        ...step,
      })
    ),
  });

describe("newestYieldAction", () => {
  it.each([
    {
      rule: "a succeeded action beats one still waiting",
      newer: read("SUCCESS", { status: "CONFIRMED" }),
      older: read("WAITING_FOR_NEXT", { status: "CONFIRMED" }),
    },
    {
      rule: "an action its host ended beats one the host still holds",
      newer: read("CANCELED", {
        status: "FAILED",
        external: Ended.make({ ...request, outcome: "REJECTED" }),
      }),
      older: read("WAITING_FOR_NEXT", { external: Pending.make(request) }),
    },
    {
      rule: "an ended action beats one whose steps read further along",
      newer: read("FAILED", { status: "CREATED" }),
      older: read("PROCESSING", { status: "CONFIRMED" }),
    },
    {
      rule: "a registered request beats the same step without one",
      newer: read(
        "WAITING_FOR_NEXT",
        { status: "CONFIRMED", external: Broadcast.make(request) },
        { external: Pending.make({ id: "workspace:request-2" }) }
      ),
      older: read(
        "WAITING_FOR_NEXT",
        { status: "CONFIRMED", external: Broadcast.make(request) },
        {}
      ),
    },
    {
      rule: "a registered request beats a transaction status further along",
      newer: read("WAITING_FOR_NEXT", { external: Pending.make(request) }),
      older: read("WAITING_FOR_NEXT", { status: "SIGNED" }),
    },
    {
      rule: "a broadcast request beats a pending one",
      newer: read("PROCESSING", { external: Broadcast.make(request) }),
      older: read("PROCESSING", { external: Pending.make(request) }),
    },
    {
      rule: "an ended request beats a pending one",
      newer: read("PROCESSING", {
        external: Ended.make({ ...request, outcome: "EXPIRED" }),
      }),
      older: read("PROCESSING", { external: Pending.make(request) }),
    },
    {
      rule: "a verified broadcast beats the outcome its host had reported",
      newer: read("WAITING_FOR_NEXT", {
        status: "CONFIRMED",
        external: Broadcast.make(request),
      }),
      older: read("CANCELED", {
        external: Ended.make({ ...request, outcome: "EXPIRED" }),
      }),
    },
    {
      rule: "a confirmed transaction beats a broadcast one",
      newer: read("WAITING_FOR_NEXT", {
        status: "CONFIRMED",
        external: Broadcast.make(request),
      }),
      older: read("PROCESSING", {
        status: "BROADCASTED",
        external: Broadcast.make(request),
      }),
    },
    {
      rule: "a sent transaction beats an unsent one",
      newer: read("PROCESSING", { status: "PENDING" }),
      older: read("CREATED", { status: "WAITING_FOR_SIGNATURE" }),
    },
  ])("$rule, whichever comes first", ({ newer, older }) => {
    expect(newestYieldAction(newer, older)).toBe(newer);
    expect(newestYieldAction(older, newer)).toBe(newer);
  });

  it("keeps the first of reads that got equally far", () => {
    const first = read("WAITING_FOR_NEXT", { status: "CONFIRMED" }, {});
    const second = read("PROCESSING", { status: "CONFIRMED" }, {});

    expect(newestYieldAction(first, second)).toBe(first);
    expect(newestYieldAction(second, first)).toBe(second);
  });

  it("finds the newest among any number of reads", () => {
    const unsent = read("CREATED", {});
    const held = read("WAITING_FOR_NEXT", { external: Pending.make(request) });
    const ended = read("SUCCESS", {
      status: "CONFIRMED",
      external: Broadcast.make(request),
    });

    expect(newestYieldAction(unsent)).toBe(unsent);
    expect(newestYieldAction(unsent, ended, held)).toBe(ended);
  });
});
