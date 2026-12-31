import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import { regionName } from "../../../../src/features/preferences/model/region-names.ts";

describe("regionName", () => {
  it.effect("names an ISO 3166-2 region code's subdivision", () =>
    Effect.gen(function* () {
      assert.strictEqual(yield* regionName("US-CA"), "California");
      assert.strictEqual(yield* regionName("AE-DU"), "Dubayy");
    })
  );

  it.effect("fails with UnknownRegion for a code the list lacks", () =>
    Effect.gen(function* () {
      for (const regionCode of ["US-XX", "constructor", ""]) {
        const error = yield* Effect.flip(regionName(regionCode));
        assert.deepStrictEqual(
          { tag: error._tag, regionCode: error.regionCode },
          { tag: "UnknownRegion", regionCode }
        );
      }
    })
  );
});
