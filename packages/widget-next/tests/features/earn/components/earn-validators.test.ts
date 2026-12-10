/**
 * The validators a Validator Policy names, as Earn lists them: in the
 * policy's order, whatever order their address lookups answer in.
 */
import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "#legacy/domain/earn/validator.ts";
import type { EarnYield } from "#legacy/domain/earn/yield-schema.ts";

import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import { validatorsAtAddressesArgs } from "../../../../src/queries/validator-directory/validator-directory.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  catalogOf,
  earnReads,
  type FakeValidators,
} from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";

const validatorYield: EarnYield = yieldApiYieldFixture({
  mechanics: {
    ...yieldApiYieldDtoFixture().mechanics,
    requiresValidatorSelection: true,
  },
});
const { network } = validatorYield.token;

const validator = (address: string, name = address, preferred = false) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, name, preferred })
  );

const offline = AsyncResult.fail(unreachable("validators"));

type ValidatorsConfig = NonNullable<HostInput["validatorsConfig"]>;

/** Earn over the validator yield, holding some of its token. */
const earnOver = (validatorsConfig: ValidatorsConfig) =>
  earnReads({
    host: { validatorsConfig },
    href: `https://host.test/?tab=earn&network=ethereum&yieldId=${validatorYield.id}`,
  });

const api = (validators: FakeValidators) => ({
  catalog: catalogOf([validatorYield]),
  yields: [validatorYield],
  balances: [{ token: validatorYield.token, amount: "5" }],
  validators,
});

const listed = (view: EarnSelectionView) =>
  view.resources.validators.items.map(({ address }) => address);

describe("Earn validators under a Validator Policy", () => {
  const apiPreferred = validator("api-preferred", "api-preferred", true);
  const others = Array.from({ length: 150 }, (_, index) =>
    validator(`validator-${index}`)
  );
  /** The directory's first page of 100, its preferred one apart. */
  const directory = api({
    preferred: [apiPreferred],
    directory: others.slice(0, 100),
    more: true,
    atAddresses: (addresses) =>
      addresses.includes("unavailable")
        ? offline
        : [apiPreferred, ...others].filter(({ address }) =>
            addresses.includes(address)
          ),
  });
  const listedUnder = (validatorsConfig: ValidatorsConfig) =>
    earnOver(validatorsConfig).resolve(directory);

  it("lists exactly the allowed validators without reading the directory", () => {
    const { reads, view } = listedUnder({
      [network]: { allowed: ["validator-120", "validator-7"] },
    });

    expect(listed(view)).toEqual(["validator-120", "validator-7"]);
    expect(reads.validators?.fromDirectory).toBe("none");
  });

  it("looks an allowlist up 100 addresses at a time and lists it in the policy's order", () => {
    const allowed = others.map(({ address }) => address).toReversed();
    const { reads, view } = listedUnder({ [network]: { allowed } });

    expect(listed(view)).toEqual(allowed);
    expect(
      validatorsAtAddressesArgs({
        addresses: reads.validators?.named ?? [],
        status: "active",
        yieldId: validatorYield.id,
      }).map(({ addresses }) => addresses.length)
    ).toEqual([100, 50]);
  });

  it("keeps the validators of the batches that load when another fails", () => {
    const allowed = [
      "unavailable",
      ...others.map(({ address }) => address).toReversed(),
    ];
    const shown: ReadonlyArray<string> = listed(
      listedUnder({ [network]: { allowed } }).view
    );

    // 151 addresses: the failed batch held 100, among them "unavailable".
    expect(shown).toHaveLength(51);
    expect(shown).toEqual(allowed.filter((address) => shown.includes(address)));
  });
});
