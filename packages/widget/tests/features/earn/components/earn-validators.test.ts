/**
 * The validators Earn lists and selects for a yield that needs them, as the
 * Earn page resolves them from its validator reads: the Validator Policy's
 * order and bounds, init params' requested validator, and the lists kept
 * across a failed refetch.
 */
import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it } from "vitest";

import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import type { EarnYield } from "../../../../src/domain/earn/yield-schema.ts";
import {
  selectValidator,
  selectYield,
  setAmount,
} from "../../../../src/features/earn/model/earn-selection/transitions.ts";
import type { EarnSelectionView } from "../../../../src/features/earn/model/earn-selection/types.ts";
import type { HostInput } from "../../../../src/services/config/host-configuration.ts";
import {
  disconnectedNormalizedWalletState,
  type NormalizedWalletState,
} from "../../../../src/services/wallet/wallet-state.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";
import {
  catalogOf,
  earnReads,
  type FakeEarnApi,
  type FakeValidators,
  loading,
  shownEntry,
} from "../../../support/earn-reads.ts";
import { unreachable } from "../../../support/queries.ts";
import { connectedWallet } from "../../../support/wallet.ts";

const validatorYieldMechanics = {
  ...yieldApiYieldDtoFixture().mechanics,
  requiresValidatorSelection: true,
};
const validatorYield: EarnYield = yieldApiYieldFixture({
  mechanics: validatorYieldMechanics,
});
const { network } = validatorYield.token;

const validator = (address: string, name = address, preferred = false) =>
  Schema.decodeSync(EarnValidator)(
    yieldApiValidatorFixture({ address, name, preferred })
  );

const offline = AsyncResult.fail(unreachable("validators"));

type ValidatorsConfig = NonNullable<HostInput["validatorsConfig"]>;

/** Earn over the validator yield, holding some of its token. */
const earnOver = ({
  validatorsConfig,
  requested,
  wallet = connectedWallet(),
}: {
  readonly validatorsConfig?: ValidatorsConfig;
  readonly requested?: string;
  readonly wallet?: NormalizedWalletState;
} = {}) =>
  earnReads({
    wallet,
    host: validatorsConfig ? { validatorsConfig } : {},
    href: `https://host.test/?tab=earn&network=ethereum&yieldId=${validatorYield.id}${
      requested ? `&validator=${requested}` : ""
    }`,
  });

const api = (validators: FakeValidators) => ({
  catalog: catalogOf([validatorYield]),
  yields: [validatorYield],
  balances: [{ token: validatorYield.token, amount: "5" }],
  validators,
});

const chosen = (view: EarnSelectionView) =>
  view.selection.validators.map(({ address }) => address);

const listed = (view: EarnSelectionView) =>
  view.resources.validators.items.map(({ address }) => address);

describe("Earn initial validator", () => {
  const first = validator(
    "0x1111111111111111111111111111111111111111",
    "First"
  );
  const requested = validator(
    "0x2222222222222222222222222222222222222222",
    "Requested"
  );
  const hostFirst = validator(
    "0x3333333333333333333333333333333333333333",
    "Host first"
  );
  const apiPreferred = validator(
    "0x4444444444444444444444444444444444444444",
    "API preferred",
    true
  );
  const unlisted = "0x5555555555555555555555555555555555555555";
  /** A directory with one API Preferred Validator, answering address lookups. */
  const policyDirectory = api({
    preferred: [apiPreferred],
    directory: [first, requested, hostFirst],
  });

  it("starts on the API's first preferred validator without a listed order", () => {
    const { view } = earnOver({
      validatorsConfig: {
        [network]: { preferred: [hostFirst.address, requested.address] },
      },
    }).resolve(policyDirectory);

    expect(chosen(view)).toEqual([apiPreferred.address]);
  });

  it("starts on the Validator Policy's first preferred validator", () => {
    const { view } = earnOver({
      validatorsConfig: {
        [network]: {
          preferred: [hostFirst.address, requested.address],
          preferredOrder: "listed",
        },
      },
    }).resolve(policyDirectory);

    expect(chosen(view)).toEqual([hostFirst.address]);
  });

  it("starts on the policy's next preferred validator when its first is unlisted", () => {
    const { view } = earnOver({
      validatorsConfig: {
        [network]: {
          preferred: [unlisted, hostFirst.address],
          preferredOrder: "listed",
        },
      },
    }).resolve(policyDirectory);

    expect(chosen(view)).toEqual([hostFirst.address]);
  });

  it("starts on the requested validator over the policy's preferred ones", () => {
    const { view } = earnOver({
      requested: requested.address,
      validatorsConfig: {
        [network]: { preferred: [hostFirst.address], preferredOrder: "listed" },
      },
    }).resolve(policyDirectory);

    expect(chosen(view)).toEqual([requested.address]);
  });

  it("keeps the requested validator after the amount changes", () => {
    const earn = earnOver({ requested: requested.address });
    const directory = api({ directory: [first, requested] });
    expect(chosen(earn.resolve(directory).view)).toEqual([requested.address]);

    earn.change((entry, shown) => setAmount(entry, shown, "1"));
    const { view } = earn.resolve(directory);

    expect(view.form.stakeAmount).toBe("1");
    expect(chosen(view)).toEqual([requested.address]);
  });

  it("finds a requested validator outside the loaded directory pages", () => {
    const { view } = earnOver({ requested: "requested" }).resolve(
      api({
        directory: [first],
        more: true,
        search: (query) => (query === "requested" ? [requested] : []),
      })
    );

    expect(chosen(view)).toEqual([requested.address]);
  });

  it("leaves the selection empty when the requested validator does not exist", () => {
    const earn = earnOver({ requested: "missing" });
    const directory = api({ directory: [first] });
    const { reads, view } = earn.resolve(directory);
    expect(reads.requestedValidators?.search).toBe("missing");
    expect(view.loading.validators).toBe(false);

    earn.change((entry, shown) => setAmount(entry, shown, "1"));
    const typed = earn.resolve(directory).view;

    expect(chosen(typed)).toEqual([]);
    expect(shownEntry(typed).cta).toMatchObject({
      _tag: "Submit",
      disabled: true,
    });
  });
});

describe("Earn default validator", () => {
  const first = validator("first", "First", true);
  const second = validator("second", "Second", true);
  const other: EarnYield = yieldApiYieldFixture({
    id: "ethereum-eth-other-staking",
    mechanics: validatorYieldMechanics,
  });

  it("waits for a newly chosen yield's own validators", () => {
    const earn = earnOver();
    const directory = {
      ...api({ preferred: [first] }),
      catalog: catalogOf([validatorYield, other]),
      yields: [validatorYield, other],
    };
    expect(chosen(earn.resolve(directory).view)).toEqual(["first"]);

    earn.change((entry, shown) => selectYield(entry, shown, other.id));
    const { view, views } = earn.resolve(directory);

    expect(views[0]?.selection.yield?.id).toBe(other.id);
    expect(chosen(views[0]!)).toEqual([]);
    expect(shownEntry(views[0]!).cta).toMatchObject({
      blocker: null,
      disabled: true,
      loading: true,
    });
    expect(chosen(view)).toEqual(["first"]);
  });

  it("stays once an amount is typed, whatever order the API answers in", () => {
    const earn = earnOver();
    earn.resolve(api({ preferred: [first, second] }));
    earn.change((entry, shown) => setAmount(entry, shown, "1"));

    const { view } = earn.resolve(api({ preferred: [second, first] }));

    expect(view.form.stakeAmount).toBe("1");
    expect(chosen(view)).toEqual(["first"]);
  });

  it("stays from when it loads under an amount typed before", () => {
    const earn = earnOver();
    const loadingFirst = { preferred: loading<ReadonlyArray<EarnValidator>>() };
    earn.resolve(api(loadingFirst));
    earn.change((entry, shown) => setAmount(entry, shown, "1"));
    expect(chosen(earn.resolve(api(loadingFirst)).view)).toEqual([]);
    earn.resolve(api({ preferred: [first, second] }));

    const { view } = earn.resolve(api({ preferred: [second, first] }));

    expect(chosen(view)).toEqual(["first"]);
  });

  it("goes once it leaves the preferred validators, though the directory has more", () => {
    const earn = earnOver();
    const listing = { directory: [validator("other")], more: true };
    earn.resolve(api({ ...listing, preferred: [first, second] }));
    earn.change((entry, shown) => setAmount(entry, shown, "1"));

    const { view } = earn.resolve(api({ ...listing, preferred: [second] }));

    expect(view.form.stakeAmount).toBe("1");
    expect(chosen(view)).toEqual([]);
    expect(shownEntry(view).cta).toMatchObject({ disabled: true });
  });

  it("stays while the lookup of the validators the host prefers fails", () => {
    const earn = earnOver({
      validatorsConfig: { [network]: { preferred: ["named"] } },
    });
    const listing = { directory: [validator("other")], more: true };
    earn.resolve(
      api({ ...listing, atAddresses: () => [validator("named", "Named")] })
    );
    earn.change((entry, shown) => setAmount(entry, shown, "1"));

    const { view } = earn.resolve(
      api({ ...listing, atAddresses: () => offline })
    );

    expect(chosen(view)).toEqual(["named"]);
  });
});

describe("Earn link to a validator under a Validator Policy", () => {
  const eligible = validator(
    "0x1111111111111111111111111111111111111111",
    "Eligible"
  );
  const excluded = validator(
    "0x2222222222222222222222222222222222222222",
    "Excluded"
  );
  /** The API lists both validators, and finds either by name or address. */
  const directory = api({
    directory: [eligible, excluded],
    search: (query) =>
      [eligible, excluded].filter(
        ({ address, name }) =>
          address === query || name?.toLowerCase() === query.toLowerCase()
      ),
  });
  const policies: Readonly<Record<string, ValidatorsConfig>> = {
    blocked: { [network]: { blocked: [excluded.address] } },
    allowed: { [network]: { allowed: [eligible.address] } },
    preferredOnly: {
      [network]: { preferred: [eligible.address], preferredOnly: true },
    },
  };

  for (const [policy, validatorsConfig] of Object.entries(policies)) {
    for (const by of ["address", "name"] as const) {
      it(`selects no validator for a link to one the ${policy} policy excludes, by ${by}`, () => {
        const earn = earnOver({
          requested: excluded[by] ?? "",
          validatorsConfig,
        });
        earn.resolve(directory);
        earn.change((entry, shown) => setAmount(entry, shown, "1"));
        const { view } = earn.resolve(directory);

        expect(listed(view)).toEqual([eligible.address]);
        expect(chosen(view)).toEqual([]);
        expect(view.loading.validators).toBe(false);
        expect(shownEntry(view).cta).toMatchObject({
          _tag: "Submit",
          disabled: true,
        });
      });

      it(`selects the validator a link names under the ${policy} policy, by ${by}`, () => {
        const { view } = earnOver({
          requested: eligible[by] ?? "",
          validatorsConfig,
        }).resolve(directory);

        expect(chosen(view)).toEqual([eligible.address]);
      });
    }
  }

  describe("opened before a wallet connects", () => {
    const connected = (requested: EarnValidator, on: FakeEarnApi) => {
      const earn = earnOver({
        requested: requested.address,
        validatorsConfig: policies.blocked!,
        wallet: disconnectedNormalizedWalletState,
      });
      earn.resolve(directory);
      earn.connect({
        ...disconnectedNormalizedWalletState,
        status: "connecting",
      });
      earn.resolve(directory);
      earn.connect(connectedWallet());
      return earn.resolve(on).view;
    };

    it("still selects no validator the policy excludes once one does", () => {
      const view = connected(excluded, directory);
      expect(view.selection.yield?.id).toBe(validatorYield.id);
      expect(listed(view)).toEqual([eligible.address]);
      expect(chosen(view)).toEqual([]);
    });

    it("still selects the validator the link names once one does", () => {
      const second = validator(
        "0x4444444444444444444444444444444444444444",
        "Second"
      );
      const both = {
        ...directory,
        validators: { directory: [eligible, second] },
      };
      expect(chosen(connected(second, both))).toEqual([second.address]);
    });

    const fallback = yieldApiYieldFixture({
      id: "ethereum-eth-fallback",
      mechanics: validatorYieldMechanics,
    });
    it.each([
      {
        name: "catalog",
        on: { catalog: catalogOf([fallback]), yields: [fallback] },
      },
      {
        name: "directory",
        on: {
          catalog: catalogOf([validatorYield, fallback]),
          yields: [fallback],
        },
      },
    ])(
      "starts another yield on its own first validator once the $name lacks the linked one",
      ({ on }) => {
        const view = connected(excluded, { ...directory, ...on });
        expect(view.selection.yield?.id).toBe(fallback.id);
        expect(chosen(view)).toEqual([eligible.address]);
      }
    );
  });

  it("finds an eligible validator that shares its name with an excluded one", () => {
    const namesake = validator(
      "0x3333333333333333333333333333333333333333",
      "Excluded"
    );
    const { view } = earnOver({
      requested: "excluded",
      validatorsConfig: policies.blocked!,
    }).resolve(
      api({
        directory: [eligible],
        more: true,
        search: () => [excluded, namesake],
      })
    );

    expect(chosen(view)).toEqual([namesake.address]);
  });
});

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
    earnOver({ validatorsConfig }).resolve(directory);
  const ranked = (preferred: Array<string>): ValidatorsConfig => ({
    [network]: { preferred, preferredOrder: "listed" },
  });
  const firstFour = (view: EarnSelectionView) =>
    view.resources.validators.items
      .slice(0, 4)
      .map(({ address, preferred }) => ({ address, preferred }));

  it("keeps the API's preferred validators first without a listed order", () => {
    const { view } = listedUnder({
      [network]: { preferred: ["validator-120", "validator-3"] },
    });

    expect(firstFour(view)).toEqual([
      { address: "api-preferred", preferred: true },
      // On the first page, so in the directory's order; then the looked-up one.
      { address: "validator-3", preferred: true },
      { address: "validator-120", preferred: true },
      { address: "validator-0", preferred: false },
    ]);
  });

  it("lists the policy's preferred validators first, in its order, then the API's", () => {
    const { reads, view } = listedUnder(
      ranked(["validator-120", "validator-3"])
    );

    expect(firstFour(view)).toEqual([
      { address: "validator-120", preferred: true },
      { address: "validator-3", preferred: true },
      { address: "api-preferred", preferred: true },
      { address: "validator-0", preferred: false },
    ]);
    // The policy's validators are looked up by address, whatever page holds them.
    expect(reads.namedValidators.flatMap(({ addresses }) => addresses)).toEqual(
      ["validator-120", "validator-3"]
    );
  });

  it("follows the policy when the host reorders its preferred validators", () => {
    expect(
      listed(listedUnder(ranked(["validator-3", "validator-120"])).view).slice(
        0,
        2
      )
    ).toEqual(["validator-3", "validator-120"]);
  });

  it("lists exactly the allowed validators without reading the directory", () => {
    const { reads, view } = listedUnder({
      [network]: { allowed: ["validator-120", "validator-7"] },
    });

    expect(listed(view)).toEqual(["validator-120", "validator-7"]);
    expect(reads.preferredValidators).toBeUndefined();
    expect(reads.directoryValidators).toBeUndefined();
  });

  it("looks an allowlist up 100 addresses at a time and lists it in the policy's order", () => {
    const allowed = others.map(({ address }) => address).toReversed();
    const { reads, view } = listedUnder({ [network]: { allowed } });

    expect(listed(view)).toEqual(allowed);
    expect(
      reads.namedValidators.map(({ addresses }) => addresses.length)
    ).toEqual([100, 50]);
  });

  it("keeps a chosen validator of an allowlist whose lookup failed", () => {
    const earn = earnOver({
      validatorsConfig: {
        [network]: { allowed: ["validator-7", "unavailable"] },
      },
    });
    expect(listed(earn.resolve(directory).view)).toEqual([]);

    // Incomplete, the list can't tell the chosen validator is gone.
    earn.change((entry, shown) =>
      selectValidator(entry, shown, {
        network,
        multiselect: false,
        validator: validator("validator-7"),
      })
    );

    expect(chosen(earn.resolve(directory).view)).toEqual(["validator-7"]);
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

describe("Earn validator directory", () => {
  const gone = validator("gone");
  const firstPage = Array.from({ length: 100 }, (_, index) =>
    validator(`validator-${index}`)
  );

  it("drops a chosen validator only once every default page has loaded without it", () => {
    const earn = earnOver();
    earn.resolve(api({ directory: [...firstPage, gone] }));
    earn.change((entry, shown) =>
      selectValidator(entry, shown, {
        network,
        multiselect: false,
        validator: gone,
      })
    );

    expect(
      chosen(earn.resolve(api({ directory: firstPage, more: true })).view)
    ).toEqual(["gone"]);
    expect(
      chosen(
        earn.resolve(
          api({ directory: [...firstPage, validator("validator-100")] })
        ).view
      )
    ).toEqual([]);
  });
});

describe("Earn validators after a failed refetch", () => {
  it("keeps the merged validators when the preferred validators fail to refetch", () => {
    const preferred = validator("preferred-validator", "Preferred", true);
    const fallback = validator("default-validator", "Default");
    const earn = earnOver();
    expect(
      listed(
        earn.resolve(api({ preferred: [preferred], directory: [fallback] }))
          .view
      )
    ).toEqual(["preferred-validator", "default-validator"]);

    const { view } = earn.resolve(
      api({
        preferred: AsyncResult.failWithPrevious(unreachable("validators"), {
          previous: Option.some(AsyncResult.success([preferred])),
        }),
        directory: [fallback],
      })
    );

    expect(view.blockingFailure).toBe(false);
    expect(listed(view)).toEqual(["preferred-validator", "default-validator"]);
  });
});
