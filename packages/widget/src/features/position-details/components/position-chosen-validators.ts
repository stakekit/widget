/**
 * What is known of the validators chosen for a pending action. A selection
 * holds only which ones; their records come from the lists the picker loaded,
 * and from a lookup by address for a choice those don't hold, such as one
 * found by an earlier search or restored from the position's draft.
 */
import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import {
  addressOnlyValidator,
  type EarnValidator,
} from "../../../domain/earn/validator.ts";
import type { YieldId } from "../../../domain/identity/identifiers.ts";
import type { ApiReadError } from "../../../queries/conventions.ts";
import {
  ValidatorsAtAddresses,
  type ValidatorsAtAddressesArgs,
  validatorsAtAddressesArgs,
} from "../../../queries/validator-directory/validator-directory.ts";
import type { PositionValidatorQueries } from "../../validator-selection/index.ts";
import type { ValidatorSelection } from "../model/pending-actions.ts";

type Validators = ReadonlyArray<EarnValidator>;

export type ChosenValidatorQueries = PositionValidatorQueries &
  Readonly<{
    chosenValidators?: ReadonlyArray<
      Readonly<{
        args: ValidatorsAtAddressesArgs;
        result: AsyncResult.AsyncResult<Validators, ApiReadError>;
      }>
    >;
  }>;

type Choosing = Readonly<{
  integration: Readonly<{ id: YieldId }>;
  selection: ValidatorSelection;
  /** The validators the balance is staked with, which it holds itself. */
  staked: Validators;
}>;

const loaded = <A>(
  result: AsyncResult.AsyncResult<A, ApiReadError> | undefined
) => result && Option.getOrUndefined(AsyncResult.value(result));

/** The validators the picker's lists hold, listed there or not. */
const listed = ({
  validators,
  searchedValidators,
  namedValidators = [],
  policyPreferred,
}: PositionValidatorQueries): Validators => [
  ...(loaded(validators)?.items ?? []),
  ...(loaded(searchedValidators)?.items ?? []),
  ...namedValidators.flatMap(({ result }) => loaded(result) ?? []),
  ...(loaded(policyPreferred) ?? []),
];

const byKey = (validators: Validators) =>
  new Map(validators.map((validator) => [validator.key, validator] as const));

/** Looks up the validators chosen that neither the balance nor a list holds. */
export const chosenValidatorQueries = <
  Current extends Readonly<{ queries: PositionValidatorQueries }>,
>(
  choosingOf: (current: Current) => Choosing | null
) => ({
  chosenValidators: {
    queryMany: ValidatorsAtAddresses,
    args: (current: Current) => {
      const choosing = choosingOf(current);
      if (choosing === null || choosing.selection.chosen.length === 0) {
        return [];
      }
      const known = byKey([...choosing.staked, ...listed(current.queries)]);
      return validatorsAtAddressesArgs({
        addresses: choosing.selection.chosen
          .filter(({ key }) => !known.has(key))
          .map(({ address }) => address),
        // One that went inactive since stays listed, to be dropped.
        status: null,
        yieldId: choosing.integration.id,
      });
    },
  },
});

/**
 * The records of the validators chosen beside those staked with. One not
 * looked up yet, or no longer found, shows by its address, so a choice can
 * always be seen and dropped.
 */
export const chosenValidatorRecords = (
  queries: ChosenValidatorQueries,
  { selection, staked }: Choosing
): Validators => {
  const stakedKeys = byKey(staked);
  const known = byKey([
    ...(queries.chosenValidators ?? []).flatMap(
      ({ result }) => loaded(result) ?? []
    ),
    ...listed(queries),
  ]);
  return selection.chosen
    .filter(({ key }) => !stakedKeys.has(key))
    .map(
      ({ key, address }) =>
        known.get(key) ?? { ...addressOnlyValidator(address), key }
    );
};
