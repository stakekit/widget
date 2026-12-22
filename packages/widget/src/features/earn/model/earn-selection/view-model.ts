import type { PositionsData } from "../../../../domain/portfolio/positions.ts";
import type { EarnEntered, EarnSelectionView } from "./types.ts";
import { disabledValidatorsViewResource } from "./view-inputs.ts";

export const makeEmptyPositionsData = (): PositionsData => new Map();

export type EarnViewFacts = {
  readonly availableCategories?: EarnSelectionView["availableCategories"];
  readonly blockingFailure?: boolean;
  readonly can?: Partial<EarnSelectionView["can"]>;
  readonly choiceLeft?: boolean;
  readonly empty?: Partial<EarnSelectionView["empty"]>;
  readonly entered: EarnEntered;
  readonly loading?: Partial<EarnSelectionView["loading"]>;
  readonly resources?: Partial<EarnSelectionView["resources"]>;
  readonly selection?: Partial<EarnSelectionView["selection"]>;
};

export const makeEarnView = ({
  availableCategories = [],
  blockingFailure = false,
  can,
  choiceLeft = false,
  empty,
  entered,
  loading,
  resources,
  selection,
}: EarnViewFacts): EarnSelectionView => ({
  availableCategories,
  blockingFailure,
  selection: {
    category: null,
    token: null,
    validators: [],
    yield: null,
    ...selection,
  },
  choiceLeft,
  form: entered,
  loading: {
    wallet: false,
    categories: false,
    initialSelection: false,
    tokens: false,
    yields: false,
    positions: false,
    validators: false,
    ...loading,
  },
  empty: {
    categories: false,
    tokens: false,
    yields: false,
    validators: false,
    ...empty,
  },
  resources: {
    positions: {
      data: makeEmptyPositionsData(),
      waiting: false,
    },
    tokenOptions: {
      items: [],
      waiting: false,
    },
    validators: disabledValidatorsViewResource,
    yields: {
      items: [],
      waiting: false,
    },
    ...resources,
  },
  can: {
    selectToken: (resources?.tokenOptions?.items.length ?? 0) > 0,
    selectYield: (resources?.yields?.items.length ?? 0) > 0,
    selectValidator: false,
    enter: false,
    ...can,
  },
});

/** Keep a warm selection visible, but disable it until the wallet settles. */
export const makeResolvingWalletView = (
  view: EarnSelectionView
): EarnSelectionView => ({
  ...view,
  blockingFailure: false,
  loading: { ...view.loading, wallet: true },
  can: {
    selectToken: false,
    selectYield: false,
    selectValidator: false,
    enter: false,
  },
});
