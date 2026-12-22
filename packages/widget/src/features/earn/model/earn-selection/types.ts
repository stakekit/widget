import type BigNumber from "bignumber.js";
import { Data } from "effect";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { EarnProvider } from "../../../../domain/earn/provider.ts";
import type { TronResource } from "../../../../domain/earn/tron-resource.ts";
import type { EligibleValidator } from "../../../../domain/earn/validator-policy.ts";
import type { EarnValidator } from "../../../../domain/earn/validator.ts";
import type { YieldProviderOrder } from "../../../../domain/earn/yield-provider-order.ts";
import type { EarnYieldWithProvider } from "../../../../domain/earn/yield-schema.ts";
import type { PreferredTokenYieldsPerNetwork } from "../../../../domain/earn/yield.ts";
import type {
  ProviderOption,
  YieldId,
} from "../../../../domain/identity/identifiers.ts";
import type { Network } from "../../../../domain/network/network.ts";
import type { PositionsData } from "../../../../domain/portfolio/positions.ts";
import type { Token, TokenString } from "../../../../domain/token/token.ts";
import type { WalletScopeKey } from "../../../../domain/wallet/wallet-scope.ts";
import type { InitParams } from "../../../../services/config/init-params.ts";
import type { YieldValidatorsKey } from "./keys.ts";

export type EarnTokenOption = {
  readonly token: Token;
  readonly availableYields: ReadonlyArray<YieldId>;
  readonly amount: BigNumber | null;
  /** The balance is worth depositing, not dust, by the funded-balance rule. */
  readonly funded: boolean;
  /** The balance's USD value; null while unpriced. */
  readonly valueUsd: BigNumber | null;
  readonly source: "balance" | "default";
};
export type EarnTokenKey = TokenString;

/** A token's directory or the yields requested by ID across tokens. */
export type YieldCatalogRead = Readonly<{
  network: Network;
  token: string | null;
  yieldIds: ReadonlyArray<YieldId>;
}>;

/**
 * What the user made their own: a category alone, a token of it, or a yield
 * of that token. A default never replaces it. An entered value always has its
 * token here.
 */
export type EarnChoice = Readonly<{
  /** Null when Earn doesn't group yields by category. */
  category: YieldCategory | null;
  tokenKey: EarnTokenKey | null;
  yieldId: YieldId | null;
}>;

/** A yield anywhere in Earn's catalog, with the category and token selecting it. */
export type CatalogYieldTarget = {
  /** Null when Earn doesn't group yields by category. */
  readonly category: YieldCategory | null;
  readonly tokenKey: EarnTokenKey;
  readonly yieldId: YieldId;
};

/** What the wallet holds, as far as the API could check. */
export type WalletHoldings = Readonly<{
  positions: PositionsData;
  /** Unchecked Yields never seen before: the wallet may hold them or not. */
  unseenYieldIds: ReadonlyArray<YieldId>;
}>;

export type EarnCatalogOperation =
  | "earn-token-catalog"
  | "earn-yield-catalog"
  | "positions-data"
  | "preferred-validators"
  | "token-balances-scan"
  | "validators";

export class EarnCatalogError extends Data.TaggedError("EarnCatalogError")<{
  readonly operation: EarnCatalogOperation;
  readonly cause: unknown;
}> {}

export type EarnEntry = {
  readonly walletScope: Pick<WalletScopeKey, "network"> | null;
  readonly walletResolution: "pending" | "settled";
  /** Yields are grouped and selected by Yield Category. */
  readonly categoryGrouping: boolean;
  readonly categoryOrder: ReadonlyArray<YieldCategory>;
  readonly initParams: InitParams | null;
  readonly preferredTokenYieldsPerNetwork?: PreferredTokenYieldsPerNetwork | null;
  /** Empty unless yields are grouped by Yield Category. */
  readonly yieldProviderOrder?: YieldProviderOrder;
};

/** What was entered for the selection; it never outlives the choice it was entered for. */
export type EarnEntered = Readonly<{
  selectedValidators: ReadonlyArray<EarnValidator> | null;
  /** Validator name or address requested by init params; resolved until the user picks one or changes yield. */
  requestedValidator: string | null;
  selectedProviderOption: ProviderOption | null;
  /** The entered amount as a decimal string; `""` until the user enters one. */
  stakeAmount: string;
  /** The user has entered an amount since the yield was chosen; validation waits for it. */
  amountTouched: boolean;
  useMaxAmount: boolean;
  tronResource: TronResource | null;
}>;

/** The user's choice and what they entered for it. */
export type EarnEntryValues = Readonly<{
  chosen: EarnChoice | null;
  entered: EarnEntered;
}>;

export type EarnSelection = {
  category: YieldCategory | null;
  token: EarnTokenOption | null;
  yield: EarnYieldWithProvider | null;
  validators: ReadonlyArray<EarnValidator>;
};

export type EarnProviderOption = {
  readonly value: ProviderOption;
  readonly provider: EarnProvider | null;
};

export type EarnSelectionView = {
  readonly blockingFailure: boolean;
  readonly selection: EarnSelection;
  /** The Earn Catalog no longer offers the user's choice, so the view shows none of it. */
  readonly choiceLeft: boolean;
  readonly form: Pick<
    EarnEntered,
    | "selectedProviderOption"
    | "stakeAmount"
    | "amountTouched"
    | "useMaxAmount"
    | "tronResource"
  >;
  readonly availableCategories: ReadonlyArray<YieldCategory>;
  readonly loading: {
    readonly wallet: boolean;
    readonly categories: boolean;
    readonly initialSelection: boolean;
    readonly tokens: boolean;
    readonly yields: boolean;
    /** The yields shown are the last token's: the token's own can replace the selected one. */
    readonly ownYields: boolean;
    readonly positions: boolean;
    /** The wallet's balances are read again after none could be. */
    readonly balance: boolean;
    readonly validators: boolean;
  };
  readonly empty: {
    readonly categories: boolean;
    readonly tokens: boolean;
    readonly yields: boolean;
    readonly validators: boolean;
  };
  readonly resources: {
    readonly positions: {
      readonly data: WalletHoldings;
      readonly waiting: boolean;
    };
    readonly tokenOptions: {
      readonly items: ReadonlyArray<EarnTokenOption>;
      readonly waiting: boolean;
    };
    readonly yields: {
      readonly items: ReadonlyArray<EarnYieldWithProvider>;
      readonly waiting: boolean;
    };
    readonly validators: {
      readonly enabled: boolean;
      readonly items: ReadonlyArray<EligibleValidator>;
      readonly key: YieldValidatorsKey | null;
    };
  };
  readonly can: {
    readonly selectToken: boolean;
    readonly selectYield: boolean;
    readonly selectValidator: boolean;
    /** The catalog and required validator choices are ready for Yield Entry. */
    readonly enter: boolean;
  };
};

export const nothingEntered: EarnEntered = {
  amountTouched: false,
  requestedValidator: null,
  selectedProviderOption: null,
  selectedValidators: null,
  stakeAmount: "",
  tronResource: null,
  useMaxAmount: false,
};

export const nothingChosen: EarnEntryValues = {
  chosen: null,
  entered: nothingEntered,
};
