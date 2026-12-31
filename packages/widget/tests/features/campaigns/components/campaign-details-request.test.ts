import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Story } from "effect/ui/testing";

import { YieldId } from "../../../../src/domain/identity/identifiers.ts";
import { CampaignDetailsRequest } from "../../../../src/features/campaigns/pages.ts";
import { RequestedCampaignDetails } from "../../../../src/features/campaigns/views.ts";

describe("CampaignDetailsRequest", () => {
  it.effect("numbers each ask, so asking again shows the details again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CampaignDetailsRequest, {});
      assert.isNull(s.model);
      const yieldId = YieldId.make("ethereum-eth-kamino-allez-vault");
      s.send(RequestedCampaignDetails.make({ yieldId }));
      assert.deepStrictEqual(s.model, { yieldId, count: 1 });
      s.send(RequestedCampaignDetails.make({ yieldId }));
      assert.deepStrictEqual(s.model, { yieldId, count: 2 });
    })
  );
});
