import type BigNumber from "bignumber.js";
import { Data } from "effect";

import type { YieldCategory } from "../../../../domain/earn/contract.ts";
import type { EarnProvider } from "../../../../domain/earn/provider.ts";
import type { TronResource } from "../../../../domain/earn/tron-resource.ts";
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

export type SelectionIdentity = Readonly<{
  category: YieldCategory | null;
  tokenKey: EarnTokenKey | null;
  yieldId: YieldId | null;
  directory: YieldCatalogRead | undefined;
}>;

/** A yield anywhere in Earn's catalog, with the category and token selecting it. */
export type CatalogYieldTarget = {
  /** Null when Earn doesn't group yields by category. */
  readonly category: YieldCategory | null;
  readonly tokenKey: EarnTokenKey;
  readonly yieldId: YieldId;
};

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
  readonly initParams?: InitParams | null;
  readonly preferredTokenYieldsPerNetwork?: PreferredTokenYieldsPerNetwork | null;
  /** Empty unless yields are grouped by Yield Category. */
  readonly yieldProviderOrder?: YieldProviderOrder;
};

export type EarnEntryIntent = {
  selectedTokenKey: EarnTokenKey | null;
  selectedYieldId: YieldId | null;
  selectedValidators: ReadonlyArray<EarnValidator> | null;
  /** Validator name or address requested by init params; resolved until the user picks one or changes yield. */
  requestedValidator: string | null;
  selectedProviderOption: ProviderOption | null;
  selectedCategory: YieldCategory | null;
  /** The entered amount as a decimal string; `""` until the user enters one. */
  stakeAmount: string;
  /** The user has entered an amount since the yield was chosen; validation waits for it. */
  amountTouched: boolean;
  useMaxAmount: boolean;
  tronResource: TronResource | null;
  /** The token or yield came from init params; a default never replaces it. */
  seededSelection: boolean;
};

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
  readonly form: Pick<
    EarnEntryIntent,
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
    readonly positions: boolean;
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
      readonly data: PositionsData;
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
      readonly items: ReadonlyArray<EarnValidator>;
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

export const makeDefaultEarnIntent = (
  initParams: InitParams | null = null
): EarnEntryIntent => ({
  amountTouched: false,
  requestedValidator: initParams?.validator ?? null,
  seededSelection: !!(initParams?.token || initParams?.yieldId),
  selectedProviderOption: null,
  selectedTokenKey: null,
  selectedValidators: null,
  selectedYieldId: null,
  stakeAmount: "",
  tronResource: null,
  useMaxAmount: false,
  selectedCategory: null,
});
