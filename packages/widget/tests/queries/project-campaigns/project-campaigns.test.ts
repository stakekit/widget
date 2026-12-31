import { describe, expect, it, vi } from "@effect/vitest";
import { DateTime, Effect, Layer, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  type YieldCampaign,
  YieldCampaignPage,
} from "../../../src/domain/earn/campaign.ts";
import { exactDecimal } from "../../../src/domain/finance/exact.ts";
import {
  earningCampaigns,
  liveCampaignRate,
  ProjectCampaigns,
} from "../../../src/queries/project-campaigns/project-campaigns.ts";
import type { ProjectCampaignsRequest } from "../../../src/services/api/resource-sources.ts";
import {
  yieldApiCampaignDtoFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";
import {
  queryTestLayer,
  unreachable,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

const page = (
  request: ProjectCampaignsRequest,
  items: ReadonlyArray<Readonly<Record<string, unknown>>>,
  total: number
) =>
  Schema.decodeSync(YieldCampaignPage)({
    items,
    limit: request.limit,
    offset: request.offset,
    total,
  });

const campaignOf = (overrides: Readonly<Record<string, unknown>> = {}) =>
  Schema.decodeSync(YieldCampaignPage)({
    items: [yieldApiCampaignDtoFixture(overrides)],
    limit: 1,
    offset: 0,
    total: 1,
  }).items![0]!;

describe("ProjectCampaigns", () => {
  it.effect(
    "reads every running and paused campaign of the project, across pages, in one place",
    () => {
      const listProjectCampaigns = vi.fn((request: ProjectCampaignsRequest) =>
        Effect.succeed(
          request.status === "active"
            ? page(
                request,
                [yieldApiCampaignDtoFixture({ id: `live-${request.offset}` })],
                150
              )
            : page(
                request,
                [
                  yieldApiCampaignDtoFixture({
                    id: "paused",
                    status: "paused",
                  }),
                ],
                1
              )
        )
      );
      return Effect.gen(function* () {
        const campaigns = yield* ProjectCampaigns.get({});
        yield* ProjectCampaigns.get({});

        expect(campaigns.map(({ id }) => id).sort()).toEqual([
          "live-0",
          "live-100",
          "paused",
        ]);
        expect(
          listProjectCampaigns.mock.calls.map(([request]) => [
            request.status,
            request.offset,
          ])
        ).toEqual(
          expect.arrayContaining([
            ["active", 0],
            ["active", 100],
            ["paused", 0],
          ])
        );
        expect(listProjectCampaigns).toHaveBeenCalledTimes(3);
      }).pipe(
        Effect.provide(
          queryTestLayer(
            ProjectCampaigns.layer.pipe(
              Layer.provide(yieldResourceSourceLayer({ listProjectCampaigns }))
            )
          )
        )
      );
    }
  );
});

describe("liveCampaignRate", () => {
  // A Yield whose rate lists no campaign part yet.
  const fixture = yieldApiYieldFixture();
  const yieldModel = {
    ...fixture,
    rewardRate: {
      ...fixture.rewardRate,
      components: [],
      total: exactDecimal(0),
    },
  };
  const campaign = campaignOf();
  const campaigns = AsyncResult.success<ReadonlyArray<YieldCampaign>, never>([
    campaign,
  ]);
  const during = DateTime.add(campaign.startTime, { days: 1 });

  it("adds the earning campaign's rate to its Yield while it earns", () => {
    const live = liveCampaignRate(earningCampaigns(campaigns, during));

    expect(live(yieldModel).rewardRate.total.toFixed()).toBe("0.042");
    expect(liveCampaignRate(new Map())(yieldModel).rewardRate).toEqual(
      yieldModel.rewardRate
    );
  });

  it("leaves Yields as they are while campaigns load or after they fail", () => {
    expect(earningCampaigns(AsyncResult.initial(true), during).size).toBe(0);
    expect(
      earningCampaigns(
        AsyncResult.fail(unreachable("project-campaigns")),
        during
      ).size
    ).toBe(0);
  });

  it("stops adding the rate once the campaign ends", () => {
    const after = DateTime.add(campaign.endTime, { days: 1 });

    expect(earningCampaigns(campaigns, after).size).toBe(0);
  });
});
