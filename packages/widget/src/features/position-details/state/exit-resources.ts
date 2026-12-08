import { Data, Duration, Option, Stream } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";

import { getKycProviderName } from "../../../domain/earn/kyc";
import { isYieldValidatorSelectionRequired } from "../../../domain/earn/yield";
import type { YieldId } from "../../../domain/identity/identifiers";
import {
  YieldOpportunityKey,
  optionalYieldOpportunityAtom,
} from "../../../resources/yield-opportunity/optional-yield-opportunity";
import { appRuntime } from "../../../runtime/app-runtime";
import {
  presentedValue,
  toPresentable,
} from "../../../shared/effect/async-result";
import { getPullResultItems } from "../../../shared/effect/pagination";
import {
  YieldValidatorsKey,
  yieldValidatorsPullAtom,
} from "../../yield-entry/index";
import {
  CurrentYieldKycGateKey,
  currentYieldKycGateAtom,
  refreshCurrentYieldKycAtom,
} from "../../yield-summary/index";

export class PositionDetailsExitResourcesKey extends Data.Class<{
  readonly yieldId: YieldId | null;
}> {}

/**
 * The yield whose validators and KYC the exit reads. Its load failure is the
 * page's to present (`resolvePositionDetailsPageState`); here it only leaves
 * nothing to read.
 */
const selectedYieldAtom = Atom.family((key: PositionDetailsExitResourcesKey) =>
  Atom.make((get) =>
    presentedValue(
      toPresentable(
        get(
          optionalYieldOpportunityAtom.foreground(
            new YieldOpportunityKey({ yieldId: key.yieldId })
          )
        )
      )
    )
  )
);

/** What the user typed in the validator picker's search field. */
const validatorSearchAtom = Atom.family(
  (_key: PositionDetailsExitResourcesKey) =>
    Atom.make("").pipe(Atom.withLabel("positionDetailsValidatorSearchAtom"))
);

/** The search the validators are fetched with, once typing pauses. */
const debouncedValidatorSearchAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) => {
    const result = appRuntime.atom((get) =>
      get.stream(validatorSearchAtom(key)).pipe(
        Stream.map((search) => search.trim()),
        Stream.changes,
        Stream.debounce(Duration.millis(300))
      )
    );
    return Atom.make((get) =>
      get(result).pipe(
        AsyncResult.value,
        Option.getOrElse(() => "")
      )
    ).pipe(Atom.withLabel("positionDetailsDebouncedValidatorSearchAtom"));
  }
);

const getValidatorsPullAtom = (
  selectedYield: Atom.Type<ReturnType<typeof selectedYieldAtom>>,
  search: string | null
) =>
  yieldValidatorsPullAtom(
    new YieldValidatorsKey({
      network: selectedYield?.token.network ?? null,
      search,
      yieldId:
        selectedYield && isYieldValidatorSelectionRequired(selectedYield)
          ? selectedYield.id
          : null,
    })
  );

/** The validators of the search the picker shows. */
const validatorsResourceAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) =>
    Atom.make((get) =>
      getValidatorsPullAtom(
        get(selectedYieldAtom(key)),
        get(debouncedValidatorSearchAtom(key)) || null
      )
    )
);

export const setPositionDetailsValidatorSearchAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) =>
    Atom.fnSync((search: string, context) =>
      context.set(validatorSearchAtom(key), search)
    )
);

export const positionDetailsExitResourcesViewAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) =>
    Atom.make((get) => {
      const selectedYield = get(selectedYieldAtom(key));
      const shouldFetchValidators = Boolean(
        selectedYield && isYieldValidatorSelectionRequired(selectedYield)
      );
      // The page waits for the unsearched list alone; a search loads inside
      // the picker, so the page, and the picker with it, stays up.
      const unsearchedResult = get(getValidatorsPullAtom(selectedYield, null));
      const validatorResult = get(get(validatorsResourceAtom(key)));
      const validatorSearch = get(validatorSearchAtom(key));
      const isDebouncing =
        validatorSearch.trim() !== get(debouncedValidatorSearchAtom(key));
      const validators = getPullResultItems(validatorResult).flatMap(
        (page) => page.items
      );
      const kyc = get(
        currentYieldKycGateAtom(
          new CurrentYieldKycGateKey({
            enabled: true,
            yieldDto: selectedYield,
          })
        )
      );

      return {
        hasMoreValidators: validatorResult.pipe(
          AsyncResult.value,
          Option.exists(({ done }) => !done)
        ),
        isLoadingMoreValidators:
          validatorResult.waiting && validators.length > 0,
        isSearchingValidators:
          shouldFetchValidators &&
          (isDebouncing || AsyncResult.isInitial(validatorResult)),
        isValidatorsLoading:
          shouldFetchValidators && AsyncResult.isInitial(unsearchedResult),
        kyc: {
          gate: kyc.gate,
          isBlocking: kyc.isBlocking,
          isChecking: kyc.isChecking,
          providerName: getKycProviderName(selectedYield),
        },
        validators: shouldFetchValidators ? validators : [],
        validatorSearch,
      } as const;
    })
);

export const loadMorePositionDetailsExitValidatorsAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) =>
    Atom.fnSync(
      (_input: undefined, context) => {
        const resource = context(validatorsResourceAtom(key));
        const result = context(resource);
        const hasMore = result.pipe(
          AsyncResult.value,
          Option.exists(({ done }) => !done)
        );
        if (!result.waiting && hasMore) {
          context.set(resource, undefined);
        }
      },
      { initialValue: undefined }
    )
);

export const refreshPositionDetailsExitKycAtom = Atom.family(
  (key: PositionDetailsExitResourcesKey) =>
    Atom.fnSync(
      (_input: undefined, context) => {
        const selectedYield = context(selectedYieldAtom(key));
        context.set(
          refreshCurrentYieldKycAtom(
            new CurrentYieldKycGateKey({
              enabled: true,
              yieldDto: selectedYield,
            })
          ),
          undefined
        );
      },
      { initialValue: undefined }
    )
);
