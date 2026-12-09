import { describe, expect, it, vi } from "@effect/vitest";
import { Effect, Layer, Schema } from "effect";
import { AsyncResult, Reactivity } from "effect/reactivity";
import { TestQuery } from "effect/ui/testing";

import type { EarnValidatorPage } from "#legacy/domain/earn/responses.ts";
import {
  EarnValidator,
  EarnValidatorKey,
} from "#legacy/domain/earn/validator.ts";
import { ValidatorAddress } from "#legacy/domain/identity/identifiers.ts";
import type {
  ValidatorDirectoryRequest,
  YieldResourceSource,
} from "#legacy/services/api/resource-sources.ts";
import { resourceInvalidationKeys } from "#legacy/services/resource-invalidation.ts";

import {
  PreferredValidators,
  Validators,
  ValidatorsAtAddress,
  ValidatorsAtAddresses,
  validatorsArgs,
  validatorsAtAddressesArgs,
} from "../../../src/queries/validator-directory/validator-directory.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../fixtures/index.ts";
import {
  flush,
  queryTestLayer,
  unreachable,
  watch,
  yieldResourceSourceLayer,
} from "../../support/queries.ts";

type ListValidators = YieldResourceSource["Service"]["listValidators"];
type Page = typeof EarnValidatorPage.Type;

const yieldId = yieldApiYieldFixture().id;

/** A decoded validator whose key is its address, or `key`. */
const makeValidator = (address: string, key = address): EarnValidator => ({
  ...Schema.decodeSync(EarnValidator)(yieldApiValidatorFixture({ address })),
  key: EarnValidatorKey.make(key),
});

const pageOf = (
  request: ValidatorDirectoryRequest,
  items: ReadonlyArray<EarnValidator>,
  total: number,
  limit = request.limit
): Page => ({ items: [...items], limit, offset: request.offset, total });

const sliced = (validators: ReadonlyArray<EarnValidator>) =>
  vi.fn<ListValidators>((request) =>
    Effect.succeed(
      pageOf(
        request,
        validators.slice(request.offset, request.offset + request.limit),
        validators.length
      )
    )
  );

const provideValidators = (listValidators: ListValidators) =>
  Effect.provide(
    queryTestLayer(
      Layer.mergeAll(
        Validators.layer,
        PreferredValidators.layer,
        ValidatorsAtAddress.layer,
        ValidatorsAtAddresses.layer
      ).pipe(Layer.provide(yieldResourceSourceLayer({ listValidators })))
    )
  );

const shown = (pages: ReadonlyArray<typeof Validators.success.value.Type>) =>
  Validators.items(pages).map((validator) => validator.address);

describe("Validators", () => {
  it.effect("shares normalized args and loads one page at a time", () => {
    const validators = Array.from({ length: 101 }, (_, index) =>
      makeValidator(`validator-${index}`)
    );
    const listValidators = sliced(validators);
    return Effect.gen(function* () {
      const args = validatorsArgs({ search: " ", status: "active", yieldId });
      const equivalent = validatorsArgs({ status: "active", yieldId });
      expect(equivalent).toEqual(args);

      expect(shown(yield* Validators.get(args))).toHaveLength(100);
      expect((yield* TestQuery.entry(Validators, args))?.more?._tag).toBe(
        "Available"
      );

      const loaded = yield* Validators.loadMore(equivalent);
      expect(shown(loaded.pages)).toHaveLength(101);
      expect(loaded.hasMore).toBe(false);
      expect(listValidators).toHaveBeenCalledTimes(2);
    }).pipe(provideValidators(listValidators));
  });

  it.effect("advances name and address search branches independently", () => {
    const byName = makeValidator("name-match");
    const byAddress = [makeValidator("address-0"), makeValidator("address-1")];
    const listValidators = vi.fn<ListValidators>((request) =>
      Effect.succeed(
        request.name
          ? pageOf(request, [byName], 1, 1)
          : pageOf(request, [byAddress[request.offset]!], 2, 1)
      )
    );
    return Effect.gen(function* () {
      const args = validatorsArgs({
        search: "needle",
        status: "active",
        yieldId,
      });

      expect(shown(yield* Validators.get(args))).toEqual([
        "name-match",
        "address-0",
      ]);
      expect(shown((yield* Validators.loadMore(args)).pages)).toEqual([
        "name-match",
        "address-0",
        "address-1",
      ]);
      expect(
        listValidators.mock.calls.map(([request]) => ({
          address: request.address,
          name: request.name,
          offset: request.offset,
        }))
      ).toEqual([
        { address: undefined, name: "needle", offset: 0 },
        { address: "needle", name: undefined, offset: 0 },
        { address: "needle", name: undefined, offset: 1 },
      ]);
    }).pipe(provideValidators(listValidators));
  });

  it.effect(
    "does not stop at a page holding only validators already shown",
    () => {
      const first = makeValidator("validator-a");
      const second = makeValidator("validator-b");
      const listValidators = vi.fn<ListValidators>((request) =>
        Effect.succeed(
          pageOf(request, [request.offset < 2 ? first : second], 3, 1)
        )
      );
      return Effect.gen(function* () {
        const args = validatorsArgs({ yieldId });

        expect(shown(yield* Validators.get(args))).toEqual(["validator-a"]);
        const repeated = yield* Validators.loadMore(args);
        expect(shown(repeated.pages)).toEqual(["validator-a"]);
        expect(repeated.hasMore).toBe(true);

        expect(shown((yield* Validators.loadMore(args)).pages)).toEqual([
          "validator-a",
          "validator-b",
        ]);
        expect(
          listValidators.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 1, 2]);
      }).pipe(provideValidators(listValidators));
    }
  );

  it.effect(
    "keeps the first page after a later page fails, and reloads from page one",
    () => {
      const first = makeValidator("validator-a");
      let failSecondPage = true;
      const listValidators = vi.fn<ListValidators>((request) =>
        request.offset > 0 && failSecondPage
          ? Effect.fail(unreachable("validator-directory"))
          : Effect.succeed(pageOf(request, [first], 2, 1))
      );
      return Effect.gen(function* () {
        const args = validatorsArgs({ yieldId });
        const list = yield* watch(Validators.changes(args));

        yield* Validators.loadMore(args).pipe(Effect.ignore);
        expect(shown(AsyncResult.getOrThrow(list.latest()))).toEqual([
          "validator-a",
        ]);
        expect((yield* TestQuery.entry(Validators, args))?.more?._tag).toBe(
          "Failed"
        );

        failSecondPage = false;
        yield* Validators.invalidate(args);
        yield* flush;
        expect(
          listValidators.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 1, 0]);
      }).pipe(provideValidators(listValidators));
    }
  );

  it.effect(
    "reads the list again when the yield catalog is invalidated",
    () => {
      const listValidators = sliced([makeValidator("validator-a")]);
      return Effect.gen(function* () {
        yield* watch(Validators.changes(validatorsArgs({ yieldId })));
        yield* Reactivity.invalidate(resourceInvalidationKeys.yieldCatalog());
        yield* flush;

        expect(listValidators).toHaveBeenCalledTimes(2);
      }).pipe(provideValidators(listValidators));
    }
  );
});

describe("PreferredValidators", () => {
  it.effect("loads the complete preferred set", () => {
    const validators = Array.from({ length: 101 }, (_, index) =>
      makeValidator(`preferred-${index}`)
    );
    const listValidators = sliced(validators);
    return Effect.gen(function* () {
      expect(yield* PreferredValidators.get({ yieldId })).toHaveLength(101);
      expect(listValidators).toHaveBeenCalledTimes(2);
      expect(
        listValidators.mock.calls.every(
          ([request]) =>
            request.preferred === true && request.status === "active"
        )
      ).toBe(true);
    }).pipe(provideValidators(listValidators));
  });
});

describe("ValidatorsAtAddress", () => {
  const resolve = (
    listValidators: ListValidators,
    address: string,
    status: "active" | null
  ) =>
    ValidatorsAtAddress.get({
      address: ValidatorAddress.make(address),
      status,
      yieldId,
    }).pipe(
      Effect.map((validators) => validators.map((validator) => validator.key)),
      provideValidators(listValidators)
    );

  it.effect(
    "resolves every validator at an address, one per subnet, by its exact address",
    () => {
      const listValidators = vi.fn<ListValidators>((request) =>
        Effect.succeed(
          pageOf(
            request,
            [
              makeValidator("validator-address", "subnet-1"),
              makeValidator("validator-address", "subnet-2"),
            ],
            2
          )
        )
      );
      return Effect.gen(function* () {
        expect(
          yield* resolve(listValidators, "validator-address", "active")
        ).toEqual(["subnet-1", "subnet-2"]);
        expect(listValidators).toHaveBeenCalledOnce();
        expect(listValidators.mock.calls[0]?.[0]).toMatchObject({
          addresses: ["validator-address"],
          offset: 0,
          status: "active",
        });
        expect(listValidators.mock.calls[0]?.[0]).not.toHaveProperty("address");
      });
    }
  );

  it.effect("resolves no validator when the directory lists none there", () => {
    const listValidators = sliced([]);
    return Effect.gen(function* () {
      expect(yield* resolve(listValidators, "validator-address", null)).toEqual(
        []
      );
      expect(listValidators.mock.calls[0]?.[0]).not.toHaveProperty("status");
    });
  });

  it.effect(
    "matches hex validator addresses in any case and other encodings exactly",
    () =>
      Effect.gen(function* () {
        const listing = (listed: string) => sliced([makeValidator(listed)]);

        expect(yield* resolve(listing("0xAbCd"), "0xaBcD", null)).toEqual([
          "0xAbCd",
        ]);
        expect(
          yield* resolve(
            listing("cosmosvaloper1AbCd"),
            "cosmosvaloper1aBcD",
            null
          )
        ).toEqual([]);
      })
  );
});

describe("ValidatorsAtAddresses", () => {
  it.effect(
    "resolves every page of the validators at several addresses",
    () => {
      // Two addresses with 75 subnets each: more rows than one page holds.
      const listed = ["validator-a", "validator-b"].flatMap((address) =>
        Array.from({ length: 75 }, (_, subnet) =>
          makeValidator(address, `${address}-${subnet}`)
        )
      );
      const listValidators = sliced(listed);
      return Effect.gen(function* () {
        const [batch] = validatorsAtAddressesArgs({
          addresses: [
            ValidatorAddress.make("validator-b"),
            ValidatorAddress.make("validator-a"),
          ],
          status: "active",
          yieldId,
        });
        if (!batch) throw new Error("No batch");
        const keys = (yield* ValidatorsAtAddresses.get(batch)).map(
          (validator) => validator.key
        );

        expect(keys).toHaveLength(150);
        expect(keys).toContain("validator-a-0");
        expect(keys).toContain("validator-b-74");
        expect(
          listValidators.mock.calls.map(([request]) => request.offset)
        ).toEqual([0, 100]);
        expect(listValidators.mock.calls[0]?.[0]).toMatchObject({
          addresses: ["validator-a", "validator-b"],
        });
      }).pipe(provideValidators(listValidators));
    }
  );
});
