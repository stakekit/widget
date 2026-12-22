import { DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  addressOnlyValidator,
  EarnValidator,
} from "../../../../src/domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../../src/domain/earn/yield-schema.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import {
  ProviderId,
  ValidatorAddress,
} from "../../../../src/domain/identity/identifiers.ts";
import { workflowInputOf } from "../../../../src/features/yield-transaction-flow/model/workflow-input.ts";
import { makeDirectTransactionLedger } from "../../../../src/services/transaction-workflow/transaction-workflow-model.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import { enterFlow, owner, previewedAction } from "../fixtures.ts";

const yieldDto: EarnYieldWithProvider = {
  ...yieldApiYieldFixture({ rewardRate: { total: "0.05", rateType: "APY" } }),
  provider: {
    id: ProviderId.make("morpho"),
    name: "Morpho",
    logoURI: "https://logos.test/morpho.svg",
    website: "https://morpho.test",
    tvlUsd: exactDecimal("1"),
  },
};

/** The `providersDetails` the wallet receives with each transaction. */
const providersDetails = (validators: ReadonlyArray<EarnValidator>) => {
  const input = workflowInputOf({
    flow: enterFlow(),
    source: { _tag: "Action", action: previewedAction(), previewedAt: null },
    subject: { yieldDto, validators },
    ledger: makeDirectTransactionLedger(),
    owner,
  });
  return input._tag === "Yield" ? input.actionMeta.providersDetails : null;
};

describe("a previewed action", () => {
  it("keeps when Review previewed it", () => {
    const previewedAt = DateTime.makeUnsafe("2026-12-10T00:00:00.000Z");
    const input = workflowInputOf({
      flow: enterFlow(),
      source: { _tag: "Action", action: previewedAction(), previewedAt },
      subject: { yieldDto, validators: [] },
      ledger: makeDirectTransactionLedger(),
      owner,
    });

    expect(input).toMatchObject({ _tag: "Yield", previewedAt });
  });
});

describe("providersDetails", () => {
  it("names a vault's own provider", () => {
    expect(providersDetails([])).toEqual([
      {
        name: "Morpho",
        address: undefined,
        rewardRate: 0.05,
        rewardType: "apy",
        website: "https://morpho.test",
        logo: "https://logos.test/morpho.svg",
      },
    ]);
  });

  it("names a validator that couldn't be read by its address, not the yield's provider", () => {
    const address = ValidatorAddress.make("unread-validator");

    expect(providersDetails([addressOnlyValidator(address)])).toMatchObject([
      { name: address, address, rewardRate: undefined },
    ]);
  });

  it("names each validator, by its address when it has no name", () => {
    const named = yieldApiValidatorFixture({
      name: "Figment",
      website: "https://figment.test",
      logoURI: "https://logos.test/figment.svg",
      rewardRate: { total: "0.04", rateType: "APR" },
    });
    const { name: _, ...unnamed } = yieldApiValidatorFixture({
      logoURI: "https://logos.test/unnamed.svg",
      rewardRate: { total: "0.03", rateType: "APR" },
    });
    const validators = [named, unnamed].map((validator) =>
      Schema.decodeUnknownSync(EarnValidator)(validator)
    );

    expect(providersDetails(validators)).toEqual([
      {
        name: "Figment",
        address: named.address,
        rewardRate: 0.04,
        rewardType: "apr",
        website: "https://figment.test",
        logo: "https://logos.test/figment.svg",
      },
      {
        name: unnamed.address,
        address: unnamed.address,
        rewardRate: 0.03,
        rewardType: "apr",
        website: undefined,
        logo: "https://logos.test/unnamed.svg",
      },
    ]);
  });
});
