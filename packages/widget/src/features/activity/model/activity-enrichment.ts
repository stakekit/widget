import { getActionValidatorAddresses } from "../../../domain/action/rules";
import type {
  IntegrationId,
  MarketId,
  TokenAddress,
} from "../../../domain/borrow/ids";
import type { Integration } from "../../../domain/borrow/integration";
import type { Market } from "../../../domain/borrow/market";
import type { BorrowActivityAction } from "../../../domain/borrow/responses";
import type { BorrowToken } from "../../../domain/borrow/token";
import type { YieldAction } from "../../../domain/earn/action-models";
import {
  addressOnlyValidator,
  type EarnValidator,
} from "../../../domain/earn/validator";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema";
import type {
  ValidatorAddress,
  YieldId,
} from "../../../domain/identity/identifiers";
import type { WalletScopeKey } from "../../../domain/wallet/wallet-scope";
import type {
  ActivityHistoryEntry,
  BorrowActivityHistoryEntry,
} from "../../../resources/activity-history/activity-history";
import { compositeKey } from "../../../shared/lib/composite-key";
import type {
  ActivityActionItem,
  BorrowActivityItem,
  YieldActivityItem,
} from "./activity-action";

/** Facts resolved for a set of Activity rows; missing facts stay absent. */
export type ActivityEnrichmentFacts = {
  readonly borrowIntegrationsById: ReadonlyMap<IntegrationId, Integration>;
  readonly borrowMarketsById: ReadonlyMap<MarketId, Market>;
  readonly validatorsByKey: ReadonlyMap<string, EarnValidator>;
  readonly yieldsById: ReadonlyMap<YieldId, EarnYieldWithProvider | null>;
};

/** Facts for a row whose own could not be loaded: it shows without them. */
export const noActivityEnrichmentFacts: ActivityEnrichmentFacts = {
  borrowIntegrationsById: new Map(),
  borrowMarketsById: new Map(),
  validatorsByKey: new Map(),
  yieldsById: new Map(),
};

export const validatorFactKey = ({
  address,
  yieldId,
}: {
  readonly address: ValidatorAddress;
  readonly yieldId: YieldId;
}) => compositeKey([yieldId, address]);

const BORROW_DEBT_ACTIONS: Record<BorrowActivityAction["action"], boolean> = {
  borrow: true,
  disableCollateral: false,
  enableCollateral: false,
  repay: true,
  supply: false,
  supplyAndBorrow: true,
  withdraw: false,
};

/** A market's loan or collateral token at an address, case-insensitively. */
export const findBorrowMarketToken = (
  market: Market,
  address: TokenAddress
): BorrowToken | null => {
  const normalized = address.toLowerCase();

  return (
    [
      market.loanToken,
      ...market.collateralTokens.map((collateral) => collateral.token),
    ].find((token) => token.address?.toLowerCase() === normalized) ?? null
  );
};

/** Borrow actions name a token by address; the market catalog names it. */
const resolveBorrowActivityToken = (
  action: BorrowActivityAction,
  market: Market | null
): BorrowToken | null => {
  if (!market) return null;

  const tokenAddress = action.rawArguments?.tokenAddress;
  if (tokenAddress) return findBorrowMarketToken(market, tokenAddress);
  if (BORROW_DEBT_ACTIONS[action.action]) return market.loanToken;
  // Pool markets list every collateral, so only an isolated market implies one.
  if (market.type === "isolated") {
    return market.collateralTokens[0]?.token ?? null;
  }
  return null;
};

/** The one join of a Yield action with its yield and validator facts. */
export const projectYieldActivityItem = (
  action: YieldAction,
  walletScope: WalletScopeKey,
  { validatorsByKey, yieldsById }: ActivityEnrichmentFacts
): YieldActivityItem => ({
  _tag: "yield",
  actionData: action,
  // The action's address stays when its validator fact is missing.
  validatorsData: (getActionValidatorAddresses(action) ?? []).map(
    (address) =>
      validatorsByKey.get(
        validatorFactKey({ address, yieldId: action.yieldId })
      ) ?? addressOnlyValidator(address)
  ),
  walletScope,
  yieldData: yieldsById.get(action.yieldId) ?? null,
});

/** The one join of a Borrow action with its market and integration facts. */
export const projectBorrowActivityItem = (
  { action, network }: BorrowActivityHistoryEntry,
  walletScope: WalletScopeKey,
  { borrowIntegrationsById, borrowMarketsById }: ActivityEnrichmentFacts
): BorrowActivityItem => {
  const market = action.rawArguments
    ? (borrowMarketsById.get(action.rawArguments.marketId) ?? null)
    : null;

  return {
    _tag: "borrow",
    actionData: action,
    integration: borrowIntegrationsById.get(action.integrationId) ?? null,
    market,
    network,
    token: resolveBorrowActivityToken(action, market),
    walletScope,
  };
};

export const projectActivityActionItem = (
  entry: ActivityHistoryEntry,
  walletScope: WalletScopeKey,
  facts: ActivityEnrichmentFacts
): ActivityActionItem =>
  entry._tag === "yield"
    ? projectYieldActivityItem(entry.action, walletScope, facts)
    : projectBorrowActivityItem(entry, walletScope, facts);
