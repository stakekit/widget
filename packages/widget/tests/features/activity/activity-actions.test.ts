import { describe, expect, it, vi } from "@effect/vitest";
import { Cause, DateTime, Effect, Layer, Schema } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { ActivityActionsPage } from "../../../src/domain/activity/models";
import type { YieldAction } from "../../../src/domain/earn/action-models";
import { ExternalRequest } from "../../../src/domain/earn/external-request";
import { EarnValidator } from "../../../src/domain/earn/validator";
import { ExternalRequestId } from "../../../src/domain/identity/identifiers";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import { ActivityExplicitIntent } from "../../../src/features/activity/model/selection";
import {
  ActivitySelectionKey,
  activityDetailsViewAtom,
} from "../../../src/features/activity/state/details";
import { externalRequestsAtom } from "../../../src/features/activity/state/external-requests";
import {
  ActivityActionsKey,
  ActivityFilterOptionsKey,
  activityActionsPullAtom,
  activityFilterOptionsAtom,
} from "../../../src/features/activity/state/page-resources";
import { yieldOpportunityResourceAtom } from "../../../src/resources/yield-opportunity/yield-opportunity";
import { appRuntime } from "../../../src/runtime/app-runtime";
import {
  ApiRequestError,
  type ValidatorDirectoryRequest,
  type YieldResourceSource,
} from "../../../src/services/api/resource-sources";
import type { ExternalRequestsSnapshot } from "../../../src/services/external-requests/external-requests";
import { toPresentable } from "../../../src/shared/effect/async-result";
import { getPullResultItems } from "../../../src/shared/effect/pagination";
import {
  yieldApiActionDtoFixture,
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../fixtures";
import {
  borrowResourceSourceLayer,
  unconfiguredBorrowResourceSourceLayer,
} from "../../utils/services/borrow-resource-source";
import {
  emptyProviderList,
  yieldResourceSourceLayer,
} from "../../utils/services/resource-sources";

const address = Schema.decodeSync(
  Schema.NonEmptyString.pipe(Schema.brand("WalletAddress"))
)("0x0000000000000000000000000000000000000001");
const network = "ethereum" as const;
const walletScope = new WalletScopeKey({ address, network });
const getActivityActions = (
  result: Atom.Type<ReturnType<typeof activityActionsPullAtom>>
) => getPullResultItems(result).flatMap((batch) => batch.actions);

describe("activity action atom boundary", () => {
  it.effect("omits a malformed action while retaining valid siblings", () =>
    Effect.gen(function* () {
      const valid = yieldApiActionDtoFixture({ id: "valid-action" });
      const malformed: Record<string, unknown> = {
        ...yieldApiActionDtoFixture({ id: "invalid-action" }),
        transactions: [
          {
            ...yieldApiActionDtoFixture().transactions[0]!,
            network: "not-a-network",
          },
        ],
      };
      const page = yield* Schema.decodeEffect(ActivityActionsPage)({
        items: [valid, malformed],
        limit: 50,
        offset: 0,
        total: 2,
      });

      expect(page.items?.map((item) => item.id)).toEqual(["valid-action"]);
      expect(page.total).toBe(2);
    })
  );

  it.effect(
    "accepts EVM unsigned transactions serialized as JSON strings",
    () =>
      Effect.gen(function* () {
        const unsignedTransaction = JSON.stringify({
          from: "0xcaA141ece9fEE66D15f0257F5c6C48E26784345C",
          gasLimit: "0x027f4b",
          to: "0xa6e768fEf2D1aF36c0cfdb276422E7881a83e951",
          data: "0x8759c2340000000000000000000000000000000000000000000000000000000000000002",
          nonce: 92,
          type: 2,
          maxFeePerGas: "0x11e1a300",
          maxPriorityFeePerGas: "0x054e0840",
          chainId: 1,
        });
        const page = yield* Schema.decodeEffect(ActivityActionsPage)({
          items: [
            yieldApiActionDtoFixture({
              id: "json-serialized-unsigned-transaction",
              transactions: [
                {
                  ...yieldApiActionDtoFixture().transactions[0]!,
                  unsignedTransaction,
                },
              ],
            }),
          ],
          limit: 50,
          offset: 0,
          total: 1,
        });

        expect(page.items?.map((item) => item.id)).toEqual([
          "json-serialized-unsigned-transaction",
        ]);
        expect(page.items?.[0]?.transactions[0]?.unsignedTransaction).toBe(
          unsignedTransaction
        );
      })
  );

  it("loads activity presentation one semantic page at a time", async () => {
    const yieldModel = yieldApiYieldFixture();
    const getOpportunity = vi.fn(() => Effect.succeed(yieldModel));
    const actions = Array.from({ length: 51 }, (_, index) =>
      yieldApiActionFixture({
        id: `action-${index}`,
        yieldId: yieldModel.id,
      })
    );
    const listActivity = vi.fn<ListActivity>(({ limit = 50, offset = 0 }) =>
      Effect.succeed({
        items: actions.slice(offset, offset + limit),
        limit,
        offset,
        total: actions.length,
      })
    );
    const registry = AtomRegistry.make({
      initialValues: [
        Atom.initialValue(
          appRuntime.layer,
          yieldResourceSourceLayer({
            getOpportunity,
            listProviders: emptyProviderList,
            listActivity,
          }).pipe(Layer.merge(unconfiguredBorrowResourceSourceLayer))
        ),
      ],
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(50)
    );
    expect(AsyncResult.getOrThrow(registry.get(resource)).done).toBe(false);
    expect(listActivity).toHaveBeenCalledOnce();
    expect(listActivity.mock.calls[0]?.[0]).toMatchObject({
      statuses: ["FAILED", "SUCCESS", "WAITING_FOR_NEXT"],
    });

    registry.set(resource, undefined);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(51)
    );
    expect(AsyncResult.getOrThrow(registry.get(resource)).done).toBe(true);
    expect(listActivity).toHaveBeenCalledTimes(2);
    expect(getOpportunity).toHaveBeenCalledOnce();
    expect(
      getActivityActions(registry.get(resource)).every(
        (action) =>
          action._tag === "yield" && action.yieldData?.id === yieldModel.id
      )
    ).toBe(true);

    unmount();
    registry.dispose();
  });

  it("bounds and deduplicates concurrent enrichment requests", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const tracked = <A>(value: A) =>
      Effect.acquireUseRelease(
        Effect.sync(() => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
        }),
        () => Effect.sleep("20 millis").pipe(Effect.as(value)),
        () =>
          Effect.sync(() => {
            inFlight -= 1;
          })
      );
    const yields = Array.from({ length: 8 }, (_, index) =>
      yieldApiYieldFixture({
        id: `activity-yield-${index}`,
        providerId: `activity-provider-${index}`,
      })
    );
    const actions = yields.flatMap((yieldModel, index) =>
      [0, 1].map((duplicate) =>
        yieldApiActionFixture({
          id: `action-${index}-${duplicate}`,
          rawArguments: { validatorAddress: `validator-${index}` },
          yieldId: yieldModel.id,
        })
      )
    );
    const yieldsById = new Map(
      yields.map((yieldModel) => [yieldModel.id, yieldModel])
    );
    const getOpportunity = vi.fn((yieldId: (typeof yields)[number]["id"]) =>
      tracked(yieldsById.get(yieldId)!)
    );
    const listProviders = vi.fn(
      (request: { readonly limit: number; readonly offset: number }) =>
        tracked({ ...request, items: [], total: 0 })
    );
    const listValidators = vi.fn((request: ValidatorDirectoryRequest) =>
      tracked(validatorPage(request))
    );
    const listActivity = vi.fn(() =>
      Effect.succeed({
        items: actions,
        limit: 50,
        offset: 0,
        total: actions.length,
      })
    );
    const registry = AtomRegistry.make({
      initialValues: [
        Atom.initialValue(
          appRuntime.layer,
          yieldResourceSourceLayer({
            getOpportunity,
            listProviders,
            listActivity,
            listValidators,
          }).pipe(Layer.merge(unconfiguredBorrowResourceSourceLayer))
        ),
      ],
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(
        actions.length
      )
    );

    expect(maxInFlight).toBeGreaterThan(1);
    expect(maxInFlight).toBeLessThanOrEqual(5);
    expect(getOpportunity).toHaveBeenCalledTimes(yields.length);
    expect(listProviders).toHaveBeenCalledOnce();
    expect(listValidators).toHaveBeenCalledTimes(yields.length);

    unmount();
    registry.dispose();
  });

  it("keeps activity usable when per-yield enrichment fails", async () => {
    const yieldModel = yieldApiYieldFixture();
    const listActivity = vi.fn(() =>
      Effect.succeed({
        items: [
          yieldApiActionFixture({ id: "action-a", yieldId: yieldModel.id }),
        ],
        limit: 50,
        offset: 0,
        total: 1,
      })
    );
    const registry = AtomRegistry.make({
      initialValues: [
        Atom.initialValue(
          appRuntime.layer,
          yieldResourceSourceLayer({
            getOpportunity: () => Effect.fail(yieldUnavailable),
            listActivity,
          }).pipe(Layer.merge(unconfiguredBorrowResourceSourceLayer))
        ),
      ],
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toMatchObject([
        { actionData: { id: "action-a" }, yieldData: null },
      ])
    );

    unmount();
    registry.dispose();
  });
});

const makeEnrichmentRegistry = (
  source: Partial<YieldResourceSource["Service"]>,
  externalRequests: ExternalRequestsSnapshot | null = null
) =>
  AtomRegistry.make({
    initialValues: [
      Atom.initialValue(externalRequestsAtom, externalRequests),
      Atom.initialValue(
        appRuntime.layer,
        yieldResourceSourceLayer({
          listProviders: emptyProviderList,
          ...source,
        }).pipe(Layer.merge(unconfiguredBorrowResourceSourceLayer))
      ),
    ],
  });

type ListActivity = YieldResourceSource["Service"]["listActivity"];

const yieldUnavailable = new ApiRequestError({
  cause: new Error("unavailable"),
  failure: {
    _tag: "ErrorStatus",
    body: { message: "unavailable" },
    status: 503,
  },
  operation: "yield-opportunity",
});

const pagedActivity =
  (actions: ReadonlyArray<YieldAction>): ListActivity =>
  ({ limit = 50, offset = 0 }) =>
    Effect.succeed({
      items: actions.slice(offset, offset + limit),
      limit,
      offset,
      total: actions.length,
    });

const validatorPage = (request: ValidatorDirectoryRequest) => ({
  items: (request.addresses ?? [undefined]).map((address) =>
    Schema.decodeSync(EarnValidator)(
      yieldApiValidatorFixture(address === undefined ? {} : { address })
    )
  ),
  limit: request.limit,
  offset: request.offset,
  total: request.addresses?.length ?? 1,
});

describe("activity enrichment per loaded page", () => {
  it("keeps enriched rows on screen while a new page enriches unseen facts", async () => {
    const seenYield = yieldApiYieldFixture({
      id: "activity-seen-yield",
      providerId: "activity-seen-provider",
    });
    const unseenYield = yieldApiYieldFixture({
      id: "activity-unseen-yield",
      providerId: "activity-unseen-provider",
    });
    const actions = [
      ...Array.from({ length: 50 }, (_, index) =>
        yieldApiActionFixture({
          id: `seen-action-${index}`,
          rawArguments: { validatorAddress: "seen-validator" },
          yieldId: seenYield.id,
        })
      ),
      yieldApiActionFixture({
        id: "unseen-action",
        rawArguments: { validatorAddress: "unseen-validator" },
        yieldId: unseenYield.id,
      }),
    ];
    let releaseUnseen: () => void = () => undefined;
    const unseenGate = new Promise<void>((resolve) => {
      releaseUnseen = resolve;
    });
    const getOpportunity = vi.fn((yieldId: string) =>
      yieldId === unseenYield.id
        ? Effect.promise(() => unseenGate).pipe(Effect.as(unseenYield))
        : Effect.succeed(seenYield)
    );
    const listValidators = vi.fn((request: ValidatorDirectoryRequest) =>
      request.addresses?.includes("unseen-validator")
        ? Effect.promise(() => unseenGate).pipe(
            Effect.as(validatorPage(request))
          )
        : Effect.succeed(validatorPage(request))
    );
    const listActivity = vi.fn(pagedActivity(actions));
    const registry = makeEnrichmentRegistry({
      getOpportunity,
      listActivity,
      listValidators,
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(50)
    );
    const firstPage = getActivityActions(registry.get(resource));
    const presentedRowCounts: Array<number | "not-ready"> = [];
    const unsubscribe = registry.subscribe(resource, (result) => {
      presentedRowCounts.push(
        toPresentable(result)._tag === "Ready"
          ? getActivityActions(result).length
          : "not-ready"
      );
    });

    registry.set(resource, undefined);

    await vi.waitFor(() =>
      expect(getOpportunity).toHaveBeenCalledWith(unseenYield.id)
    );
    expect(toPresentable(registry.get(resource))).toMatchObject({
      _tag: "Ready",
      refreshing: true,
    });
    expect(getActivityActions(registry.get(resource))).toEqual(firstPage);

    releaseUnseen();

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(51)
    );
    expect(getActivityActions(registry.get(resource)).slice(0, 50)).toEqual(
      firstPage
    );
    expect(getActivityActions(registry.get(resource))[50]).toMatchObject({
      validatorsData: [{ address: "unseen-validator" }],
      yieldData: { id: unseenYield.id },
    });
    expect(firstPage[0]).toMatchObject({
      validatorsData: [{ address: "seen-validator" }],
      yieldData: { id: seenYield.id },
    });
    expect(presentedRowCounts.length).toBeGreaterThan(0);
    expect(
      presentedRowCounts.every((count) => count !== "not-ready" && count >= 50)
    ).toBe(true);
    expect(
      getOpportunity.mock.calls.filter(([yieldId]) => yieldId === seenYield.id)
    ).toHaveLength(1);
    expect(
      listValidators.mock.calls.filter(([request]) =>
        request.addresses?.includes("seen-validator")
      )
    ).toHaveLength(1);

    unsubscribe();
    unmount();
    registry.dispose();
  });

  it("propagates an enrichment defect instead of absorbing it", async () => {
    const yieldModel = yieldApiYieldFixture();
    const registry = makeEnrichmentRegistry({
      getOpportunity: () => Effect.die(new Error("enrichment defect")),
      listActivity: pagedActivity([
        yieldApiActionFixture({ id: "action-a", yieldId: yieldModel.id }),
      ]),
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() => {
      const result = registry.get(resource);
      expect(AsyncResult.isFailure(result) && Cause.hasDies(result.cause)).toBe(
        true
      );
    });

    unmount();
    registry.dispose();
  });

  it("enriches Activity details with the same join as the list", async () => {
    const yieldModel = yieldApiYieldFixture();
    const action = yieldApiActionFixture({
      address,
      id: "shared-join-action",
      rawArguments: { validatorAddress: "shared-validator" },
      yieldId: yieldModel.id,
    });
    const registry = makeEnrichmentRegistry({
      getActivityAction: () => Effect.succeedSome(action),
      getOpportunity: () => Effect.succeed(yieldModel),
      listActivity: pagedActivity([action]),
      listValidators: (request: Parameters<typeof validatorPage>[0]) =>
        Effect.succeed(validatorPage(request)),
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const details = activityDetailsViewAtom(
      new ActivitySelectionKey({
        intent: new ActivityExplicitIntent({ actionId: action.id }),
        scope: walletScope,
        surface: "execution",
      })
    );
    const unmountList = registry.mount(resource);
    const unmountDetails = registry.mount(details);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(1)
    );
    await vi.waitFor(() => expect(registry.get(details).status).toBe("ready"));
    const detailsView = registry.get(details);
    const [listRow] = getActivityActions(registry.get(resource));

    expect(listRow).toMatchObject({
      validatorsData: [{ address: "shared-validator" }],
      yieldData: { id: yieldModel.id },
    });
    expect(detailsView.status === "ready" && detailsView.item).toEqual(listRow);

    unmountDetails();
    unmountList();
    registry.dispose();
  });

  it("keeps an action's validator address when the directory lists none there", async () => {
    const yieldModel = yieldApiYieldFixture();
    const action = yieldApiActionFixture({
      address,
      id: "unlisted-validator-action",
      rawArguments: { validatorAddress: "unlisted-validator" },
      yieldId: yieldModel.id,
    });
    const listValidators = vi.fn((request: ValidatorDirectoryRequest) =>
      Effect.succeed({
        items: [],
        limit: request.limit,
        offset: request.offset,
        total: 0,
      })
    );
    const registry = makeEnrichmentRegistry({
      getOpportunity: () => Effect.succeed(yieldModel),
      listActivity: pagedActivity([action]),
      listValidators,
    });
    const resource = activityActionsPullAtom(
      new ActivityActionsKey({
        borrowEnabled: false,
        filter: "all",
        scope: walletScope,
        tracksExternalRequests: false,
      })
    );
    const unmount = registry.mount(resource);

    await vi.waitFor(() =>
      expect(getActivityActions(registry.get(resource))).toHaveLength(1)
    );
    expect(getActivityActions(registry.get(resource))[0]).toMatchObject({
      validatorsData: [{ address: "unlisted-validator" }],
    });
    // A past action can name a validator that is no longer active.
    expect(listValidators.mock.calls[0]?.[0]).not.toHaveProperty("status");

    unmount();
    registry.dispose();
  });

  it("withdraws Continue from an open Solana receipt once a check found its step expired", async () => {
    const yieldModel = yieldApiYieldFixture();
    const broadcast = yieldApiTransactionFixture({
      id: "first-step",
      network: "solana",
      status: "CONFIRMED",
      stepIndex: 0,
      external: ExternalRequest.cases.Broadcast.make({
        id: ExternalRequestId.make("workspace:first-step"),
      }),
    });
    const next = yieldApiTransactionFixture({
      id: "next-step",
      network: "solana",
      status: "CREATED",
      stepIndex: 1,
      unsignedTransaction: "0xpayload",
    });
    const opened = yieldApiActionFixture({
      address,
      id: "expiring-action",
      status: "WAITING_FOR_NEXT",
      transactions: [broadcast, next],
      yieldId: yieldModel.id,
    });
    const checked = {
      ...opened,
      transactions: [
        broadcast,
        {
          ...next,
          expiresAt: DateTime.makeUnsafe("2026-01-01T00:00:00.000Z"),
          unsignedTransaction: null,
        },
      ],
    };
    const continuable = async (discovered: YieldAction) => {
      const registry = makeEnrichmentRegistry(
        {
          // The receipt's own read was made while the step was still valid.
          getActivityAction: () => Effect.succeedSome(opened),
          getOpportunity: () => Effect.succeed(yieldModel),
        },
        { actions: [discovered], progress: new Map() }
      );
      const details = activityDetailsViewAtom(
        new ActivitySelectionKey({
          intent: new ActivityExplicitIntent({ actionId: opened.id }),
          scope: walletScope,
          surface: "review",
        })
      );
      const unmount = registry.mount(details);
      await vi.waitFor(() =>
        expect(registry.get(details)).toMatchObject({
          item: { yieldData: { id: yieldModel.id } },
          status: "ready",
        })
      );
      const view = registry.get(details);
      unmount();
      registry.dispose();
      return view.status === "ready" && view.canContinue;
    };

    expect(await continuable(opened)).toBe(true);
    expect(await continuable(checked)).toBe(false);
  });

  it("recovers details continuation after the Yield Resource recovers", async () => {
    const yieldModel = yieldApiYieldFixture();
    // The fixture's far-future createdAt keeps the continuation window open.
    const action = yieldApiActionFixture({
      address,
      id: "recovering-yield-action",
      status: "WAITING_FOR_NEXT",
      yieldId: yieldModel.id,
    });
    let yieldAvailable = false;
    const registry = makeEnrichmentRegistry({
      getActivityAction: () => Effect.succeedSome(action),
      getOpportunity: () =>
        yieldAvailable
          ? Effect.succeed(yieldModel)
          : Effect.fail(yieldUnavailable),
      listValidators: (request: Parameters<typeof validatorPage>[0]) =>
        Effect.succeed(validatorPage(request)),
    });
    const details = activityDetailsViewAtom(
      new ActivitySelectionKey({
        intent: new ActivityExplicitIntent({ actionId: action.id }),
        scope: walletScope,
        surface: "review",
      })
    );
    const unmount = registry.mount(details);

    await vi.waitFor(() =>
      expect(registry.get(details)).toMatchObject({
        canContinue: false,
        item: { yieldData: null },
        status: "ready",
      })
    );

    yieldAvailable = true;
    registry.refresh(yieldOpportunityResourceAtom.local(yieldModel.id));

    await vi.waitFor(() =>
      expect(registry.get(details)).toMatchObject({
        canContinue: true,
        item: { yieldData: { id: yieldModel.id } },
        status: "ready",
      })
    );

    unmount();
    registry.dispose();
  });
});

describe("Activity filter options", () => {
  const readFilterOptions = (borrowEnabled: boolean) => {
    const listActivity = vi.fn(
      (request: { readonly yieldTypes?: ReadonlyArray<string> }) =>
        Effect.succeed({
          items: [],
          limit: 1,
          offset: 0,
          total:
            request.yieldTypes === undefined ||
            request.yieldTypes.includes("staking")
              ? 3
              : 0,
        })
    );
    const listActions = vi.fn(() =>
      Effect.succeed({ items: [], limit: 1, offset: 0, total: 2 })
    );
    const registry = AtomRegistry.make({
      initialValues: [
        Atom.initialValue(
          appRuntime.layer,
          Layer.mergeAll(
            yieldResourceSourceLayer({ listActivity }),
            borrowResourceSourceLayer({ listActions })
          )
        ),
      ],
    });
    const options = AsyncResult.getOrThrow(
      registry.get(
        activityFilterOptionsAtom(
          new ActivityFilterOptionsKey({
            borrowEnabled,
            scope: walletScope,
            tracksExternalRequests: false,
          })
        )
      )
    );
    registry.dispose();

    return { listActions, options };
  };

  it("lists a Borrow filter with its network-filtered count when Borrow is enabled", () => {
    const { options } = readFilterOptions(true);

    expect(options[0]).toEqual({ count: 5, filter: "all" });
    expect(options.at(-1)).toEqual({ count: 2, filter: "borrow" });
  });

  it("neither lists nor counts Borrow when Borrow is disabled", () => {
    const { listActions, options } = readFilterOptions(false);

    expect(options).not.toContainEqual(
      expect.objectContaining({ filter: "borrow" })
    );
    expect(listActions).not.toHaveBeenCalled();
  });
});
