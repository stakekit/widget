import type BigNumber from "bignumber.js";
import { Result, Schema } from "effect";

import {
  PendingActionStateKey,
  preparePendingActionCommand,
} from "../../../domain/action/action-command.ts";
import {
  isPendingActionValidatorAddressesRequired,
  isRedelegation,
} from "../../../domain/action/pending-action.ts";
import type { PendingAction } from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import {
  type EarnValidator,
  EarnValidatorKey,
  exceedsMaxSelectedValidators,
} from "../../../domain/earn/validator.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getTokenPriceInUSD } from "../../../domain/finance/price.ts";
import type { Prices } from "../../../domain/finance/prices.ts";
import {
  ValidatorAddress,
  type WalletAddress,
} from "../../../domain/identity/identifiers.ts";
import {
  getBalanceValidators,
  type PositionBalancesByType,
} from "../../../domain/portfolio/positions.ts";
import type { AdditionalAddresses } from "../../../domain/wallet/address.ts";
import { fromAmountValue } from "../../../shared/lib/amount-value.ts";
import { chooseValidator } from "../../validator-selection/index.ts";
import { confidentialEntryUnderlying } from "../../yield-entry/index.ts";
import { pendingActionNeedsValidatorSelection } from "./flow-actions.ts";
import { getPendingActionCards } from "./pending-action-cards.ts";
import {
  getPendingActionOffers,
  type PendingActionOffer,
} from "./pending-action-offers.ts";
import type { PricesStatus } from "./priced-fiat.ts";

type PositionBalance =
  PositionBalancesByType extends Map<unknown, Array<infer Balance>>
    ? Balance
    : never;

/** A Pending Action the position offers, valued for its row. */
export type PositionPendingAction = PendingActionOffer<PositionBalance> &
  Readonly<{
    amountUsd: BigNumber | null;
    /** Whether the prices that value `amount` are in, so `amountUsd` is too. */
    amountUsdStatus: PricesStatus;
  }>;

/** An amount the user entered for a pending action, by its state key. */
export const PendingActionAmount = Schema.Struct({
  key: PendingActionStateKey,
  amount: Schema.String,
});
export type PendingActionAmount = typeof PendingActionAmount.Type;

const enteredAmounts = (amounts: ReadonlyArray<PendingActionAmount>) =>
  new Map(
    amounts.map(({ key, amount }) => [key, fromAmountValue(amount)] as const)
  );

/**
 * The position's Pending Actions, each once, valued in USD once the prices
 * are in; encrypted rows carry the unpriced confidential asset.
 */
export const positionPendingActions = ({
  amounts,
  balancesByType,
  integration,
  prices,
  pricesStatus,
}: {
  readonly amounts: ReadonlyArray<PendingActionAmount>;
  readonly balancesByType: PositionBalancesByType;
  readonly integration: EarnYieldWithProvider;
  readonly prices: Prices | null;
  readonly pricesStatus: PricesStatus;
}): ReadonlyArray<PositionPendingAction> =>
  getPendingActionOffers({
    balances: [...balancesByType.values()].flat(),
    enteredAmounts: enteredAmounts(amounts),
  }).map((offer) => ({
    ...offer,
    amountUsd:
      prices && offer.amount
        ? getTokenPriceInUSD({
            amount: offer.amount,
            prices,
            token:
              confidentialEntryUnderlying(
                integration,
                offer.yieldBalance.token
              ) ?? offer.yieldBalance.token,
          })
        : null,
    amountUsdStatus: pricesStatus,
  }));

/** The position's Pending Actions as the page shows them: a card per balance. */
export const pendingActionCards = (
  offers: ReadonlyArray<PositionPendingAction>
) => getPendingActionCards(offers);

/**
 * Keeps an entered amount only for an action the position offers, replacing
 * the amount it had.
 */
export const enterPendingActionAmount = ({
  amount,
  amounts,
  key,
  offers,
}: {
  readonly amount: string;
  readonly amounts: ReadonlyArray<PendingActionAmount>;
  readonly key: PendingActionStateKey;
  readonly offers: ReadonlyArray<PositionPendingAction>;
}): ReadonlyArray<PendingActionAmount> =>
  offers.some((offer) => offer.key === key)
    ? [...amounts.filter((entry) => entry.key !== key), { key, amount }]
    : amounts;

/** Which validator is chosen; what is known of it stays with its Resource. */
const ChosenValidator = Schema.Struct({
  key: EarnValidatorKey,
  address: ValidatorAddress,
});

/**
 * The validator selection of a pending action, open over the position's
 * page: the action it is for, whether several may be chosen, the keys of the
 * validators it leaves out (a Redelegation's own), and which are chosen.
 */
export const ValidatorSelection = Schema.Struct({
  offerId: Schema.String,
  multiSelect: Schema.Boolean,
  excluded: Schema.Array(Schema.String),
  chosen: Schema.Array(ChosenValidator),
});
export type ValidatorSelection = typeof ValidatorSelection.Type;

const toChosen = ({
  key,
  address,
}: EarnValidator): typeof ChosenValidator.Type => ({ key, address });

/**
 * The validators the selection's balance is staked with now, but those it
 * leaves out. The directory may not list them.
 */
export const stakedValidators = (
  offers: ReadonlyArray<PositionPendingAction>,
  { offerId, excluded }: ValidatorSelection
): ReadonlyArray<EarnValidator> => {
  const offer = offers.find(({ id }) => id === offerId);
  return offer
    ? getBalanceValidators(offer.yieldBalance).filter(
        ({ key }) => !excluded.includes(key)
      )
    : [];
};

/**
 * The selection opens on the validators the balance is staked with, chosen;
 * a Redelegation moves away from them, so it opens with none chosen and
 * leaves them out.
 */
const openValidatorSelection = (
  offer: Pick<PositionPendingAction, "id" | "pendingAction" | "yieldBalance">
): ValidatorSelection => {
  const own = getBalanceValidators(offer.yieldBalance);
  const movesAway = isRedelegation(
    offer.pendingAction.type,
    offer.yieldBalance.type
  );
  return {
    offerId: offer.id,
    multiSelect: isPendingActionValidatorAddressesRequired(offer.pendingAction),
    excluded: movesAway ? own.map((validator) => validator.key) : [],
    chosen: movesAway ? [] : own.map(toChosen),
  };
};

/**
 * The selection a deep link opens: the first action of `type` the position
 * offers that needs its validators chosen; null without one.
 */
export const deepLinkedValidatorSelection = (
  offers: ReadonlyArray<PositionPendingAction>,
  type: PendingAction["type"]
): ValidatorSelection | null => {
  const offer = offers.find(
    (candidate) =>
      candidate.pendingAction.type === type &&
      pendingActionNeedsValidatorSelection(candidate.pendingAction)
  );
  return offer ? openValidatorSelection(offer) : null;
};

/**
 * Chooses a validator: one alone replaces the choice, several toggle it up
 * to the network's limit. A choice never leaves none chosen.
 */
export const toggleValidator = ({
  network,
  selection,
  validator,
}: {
  readonly network: EarnBalance["token"]["network"];
  readonly selection: ValidatorSelection;
  readonly validator: EarnValidator;
}): ValidatorSelection => {
  const chosen = chooseValidator(
    selection.chosen,
    toChosen(validator),
    selection.multiSelect,
    network
  );
  return chosen === selection.chosen ? selection : { ...selection, chosen };
};

/** The connected wallet a pending action is submitted from. */
type PendingActionWallet = Readonly<{
  address: WalletAddress;
  additionalAddresses: AdditionalAddresses | null;
}>;

/**
 * What running a pending action does: open its validator selection when it
 * needs one chosen and none was, start it once its command is prepared, or
 * nothing when the position no longer offers it as it stands (an amount out
 * of range included) or is only as last read, more validators are chosen than
 * its network takes, or no wallet is connected.
 */
export const pendingActionDecision = ({
  integration,
  offer,
  upToDate,
  validators,
  wallet,
}: {
  readonly integration: EarnYieldWithProvider;
  readonly offer: PositionPendingAction | undefined;
  /** False when the position is as last read: it may have run since. */
  readonly upToDate: boolean;
  /** The validators chosen in its selection; null when none was opened. */
  readonly validators: ReadonlyArray<ValidatorAddress> | null;
  readonly wallet: PendingActionWallet | null;
}) => {
  if (!offer || offer.validation || !upToDate) {
    return { _tag: "Unavailable" } as const;
  }
  if (
    validators === null &&
    pendingActionNeedsValidatorSelection(offer.pendingAction)
  ) {
    return { _tag: "Open", selection: openValidatorSelection(offer) } as const;
  }
  const selectedValidators = [...new Set(validators ?? [])];
  if (
    wallet === null ||
    exceedsMaxSelectedValidators(integration.network, selectedValidators.length)
  ) {
    return { _tag: "Unavailable" } as const;
  }
  const prepared = preparePendingActionCommand({
    additionalAddresses: wallet.additionalAddresses,
    address: wallet.address,
    amount: offer.amount,
    integration,
    pendingAction: offer.pendingAction,
    selectedValidators,
    yieldBalance: offer.yieldBalance,
  });
  return Result.isFailure(prepared)
    ? ({ _tag: "Unavailable" } as const)
    : ({
        _tag: "Start",
        offer,
        prepared: prepared.success,
        // A Redelegation's Review names the validators it moves to.
        redelegatesTo: isRedelegation(
          offer.pendingAction.type,
          offer.yieldBalance.type
        )
          ? selectedValidators
          : [],
      } as const);
};
