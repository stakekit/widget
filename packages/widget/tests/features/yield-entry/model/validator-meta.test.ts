import { describe, expect, it } from "vitest";

import { getValidatorMetaInfo } from "../../../../src/features/yield-entry/index.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";

const websiteOf = (website: string) =>
  getValidatorMetaInfo(
    {
      rewardRate: undefined,
      rewardType: undefined,
      stakedBalanceToken: undefined,
      website,
    },
    standaloneTranslator("en").t,
    "en"
  ).website;

describe("A validator's website", () => {
  it.each([
    ["https://a.b/c", "https://a.b/c"],
    ["iqlusion.io", "https://iqlusion.io"],
    [" https://a.b", "https://a.b"],
  ])("%j never opens a page of the host's own site", (website, href) => {
    expect(websiteOf(website)?.href).toBe(href);
  });

  it("is left out when blank", () => {
    expect(websiteOf(" ")).toBeNull();
  });
});
