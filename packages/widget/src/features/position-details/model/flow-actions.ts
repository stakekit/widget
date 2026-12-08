import type BigNumber from "bignumber.js";
import { Data, Array as EArray, Option, Result } from "effect";

import {
  getPendingActionStateKey,
  preparePendingActionCommand,
} from "../../../domain/action/action-command";
import {
  isPendingActionValidatorAddressesRequired,
  isPendingActionValidatorAddressRequired,
  isRedelegation,
} from "../../../domain/action/pending-action";
import type { ExitReceiveToken } from "../../../domain/action/rules";
import {
  ActionCommand,
  type PendingAction,
} from "../../../domain/earn/action-models";
import {
  type EarnBalance,
  getVisibleShares,
} from "../../../domain/earn/balance";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault";
import { getExitUnit } from "../../../domain/earn/denomination";
import {
  type EarnValidator,
  type EarnValidatorKey,
  getMaxSelectedValidators,
} from "../../../domain/earn/validator";
import { getYieldActionArg } from "../../../domain/earn/yield";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema";
import { toBaseUnits } from "../../../domain/finance/base-units";
import { truncateToTokenDecimals } from "../../../domain/finance/exact";
import type {
  ValidatorAddress,
  WalletAddress,
} from "../../../domain/identity/identifiers";
import type { Token } from "../../../domain/token/token";
import type { AdditionalAddresses } from "../../../domain/wallet/address";
import { compositeKey } from "../../../shared/lib/composite-key";
import type { PendingActionOffer } from "./pending-action-offers";

class PendingActionAttemptId extends Data.Class<{
  readonly value: string;
}> {}

type PendingActionSelection = Readonly<{
  readonly pendingAction: PendingAction;
  readonly yieldBalance: EarnBalance;
}>;

/** Selected validators by key, so subnets of one address stay distinct. */
type PendingActionSelectedValidators = ReadonlyMap<
  EarnValidatorKey,
  EarnValidator
>;

export type PendingActionModalState =
  | Readonly<{
      readonly _tag: "Closed";
      readonly attemptId: null;
      readonly excludedValidators: ReadonlySet<EarnValidatorKey>;
      readonly multiSelect: false;
      readonly pendingAction: null;
      readonly selectedValidators: PendingActionSelectedValidators;
    }>
  | Readonly<{
      readonly _tag: "Open";
      readonly attemptId: PendingActionAttemptId;
      /** Validators the picker leaves out: a Redelegation's own. */
      readonly excludedValidators: ReadonlySet<EarnValidatorKey>;
      readonly multiSelect: boolean;
      readonly pendingAction: PendingActionSelection;
      readonly selectedValidators: PendingActionSelectedValidators;
    }>;

export type PendingActionModalStore = Readonly<{
  readonly explicit: boolean;
  readonly nextRevision: number;
  readonly state: PendingActionModalState;
}>;

/** The flow a modal's choice started, or tried to: its attempt settled. */
export type PendingActionSubmissionReceipt = Readonly<{
  readonly attemptId: PendingActionAttemptId;
}>;

export const closedPendingActionModalState: PendingActionModalState = {
  _tag: "Closed",
  attemptId: null,
  excludedValidators: new Set(),
  multiSelect: false,
  pendingAction: null,
  selectedValidators: new Map(),
};

export const makePendingActionModalStore = (): PendingActionModalStore => ({
  explicit: false,
  nextRevision: 1,
  state: closedPendingActionModalState,
});

/**
 * The picker opens on the validators the balance is staked with, chosen; a
 * Redelegation moves away from them, so it opens with none chosen and leaves
 * them out.
 */
const makeOpenPendingActionModalState = ({
  attemptId,
  pendingAction,
  yieldBalance,
}: PendingActionSelection & {
  readonly attemptId: PendingActionAttemptId;
}): PendingActionModalState => {
  const stakedWith = [
    ...(yieldBalance.validators ?? []),
    ...(yieldBalance.validator ? [yieldBalance.validator] : []),
  ];
  const movesAway = isRedelegation(pendingAction.type, yieldBalance.type);
  return {
    _tag: "Open",
    attemptId,
    excludedValidators: new Set(
      movesAway ? stakedWith.map((validator) => validator.key) : []
    ),
    multiSelect: isPendingActionValidatorAddressesRequired(pendingAction),
    pendingAction: { pendingAction, yieldBalance },
    selectedValidators: new Map(
      movesAway
        ? []
        : stakedWith.map((validator) => [validator.key, validator] as const)
    ),
  };
};

export const openPendingActionModal = ({
  input,
  store,
}: {
  readonly input: PendingActionSelection;
  readonly store: PendingActionModalStore;
}): PendingActionModalStore => ({
  explicit: true,
  nextRevision: store.nextRevision + 1,
  state: makeOpenPendingActionModalState({
    ...input,
    attemptId: new PendingActionAttemptId({
      value: `explicit:${store.nextRevision}`,
    }),
  }),
});

export const makeAutomaticPendingActionModalState = (
  input: PendingActionSelection
): PendingActionModalState =>
  makeOpenPendingActionModalState({
    ...input,
    attemptId: new PendingActionAttemptId({
      value: compositeKey([
        "automatic",
        input.yieldBalance.address,
        input.yieldBalance.type,
        input.pendingAction.intent,
        input.pendingAction.type,
        input.pendingAction.passthrough,
        input.pendingAction.amount?.toJSON() ?? null,
      ]),
    }),
  });

export const closePendingActionModal = (
  store: PendingActionModalStore
): PendingActionModalStore => ({
  ...store,
  explicit: true,
  state: closedPendingActionModalState,
});

export const reconcilePendingActionModalReceipt = ({
  receipt,
  store,
}: {
  readonly receipt: PendingActionSubmissionReceipt | null;
  readonly store: PendingActionModalStore;
}): PendingActionModalStore =>
  store.state._tag === "Open" &&
  receipt?.attemptId.value === store.state.attemptId.value
    ? closePendingActionModal(store)
    : store;

export const togglePendingActionValidator = ({
  store,
  validator,
}: {
  readonly store: PendingActionModalStore;
  readonly validator: EarnValidator;
}): PendingActionModalStore => {
  if (store.state._tag !== "Open") return store;

  const selectedValidators = new Map(store.state.selectedValidators);
  const maxSelected = getMaxSelectedValidators(
    store.state.pendingAction.yieldBalance.token.network
  );
  if (store.state.multiSelect && selectedValidators.has(validator.key)) {
    selectedValidators.delete(validator.key);
  } else if (!store.state.multiSelect) {
    selectedValidators.clear();
    selectedValidators.set(validator.key, validator);
  } else if (maxSelected === null || selectedValidators.size < maxSelected) {
    selectedValidators.set(validator.key, validator);
  }
  return selectedValidators.size > 0
    ? { ...store, state: { ...store.state, selectedValidators } }
    : store;
};

/** The addresses a pending action submits for the selected validators. */
export const getPendingActionValidatorAddresses = (
  state: PendingActionModalState
): ReadonlyArray<ValidatorAddress> => [
  ...new Set(
    [...state.selectedValidators.values()].map(({ address }) => address)
  ),
];

export const pendingActionNeedsValidatorSelection = (
  pendingAction: PendingAction
): boolean =>
  isPendingActionValidatorAddressesRequired(pendingAction) ||
  isPendingActionValidatorAddressRequired(pendingAction);

type PositionDetailsExitFacts = Readonly<{
  readonly additionalAddresses: AdditionalAddresses | null;
  readonly address: WalletAddress;
  readonly amount: BigNumber;
  readonly integration: EarnYieldWithProvider;
  readonly receiveToken: ExitReceiveToken | null;
  readonly stakedOrLiquidBalances: ReadonlyArray<EarnBalance>;
  readonly token: Token;
  readonly useMaxAmount: boolean;
}>;

const preparePositionDetailsExitAction = (facts: PositionDetailsExitFacts) => {
  const outputToken = facts.receiveToken?.address;
  if (
    getYieldActionArg(facts.integration, "exit", "outputToken")?.required &&
    !outputToken
  ) {
    return null;
  }

  const optionArguments = (() => {
    const providerArgument = getYieldActionArg(
      facts.integration,
      "exit",
      "providerId"
    );
    const tronResourceArgument = getYieldActionArg(
      facts.integration,
      "exit",
      "tronResource"
    );
    const providerId = providerArgument?.required
      ? providerArgument.options[0]
      : undefined;
    const tronResource = tronResourceArgument?.required
      ? tronResourceArgument.options[0]
      : undefined;
    if (providerArgument?.required && !providerId) return null;
    if (tronResourceArgument?.required && !tronResource) return null;

    return {
      ...(providerId ? { providerId } : {}),
      ...(tronResource ? { tronResource } : {}),
    };
  })();
  if (!optionArguments) return null;

  const validatorArguments = (() => {
    const validatorAddressesRequired = Boolean(
      getYieldActionArg(facts.integration, "exit", "validatorAddresses")
        ?.required
    );
    const validatorAddressRequired = Boolean(
      getYieldActionArg(facts.integration, "exit", "validatorAddress")?.required
    );
    const subnetRequired = Boolean(
      getYieldActionArg(facts.integration, "exit", "subnetId")?.required
    );
    if (
      !validatorAddressesRequired &&
      !validatorAddressRequired &&
      !subnetRequired
    ) {
      return {};
    }

    const pluralBalance = validatorAddressesRequired
      ? EArray.findFirst(facts.stakedOrLiquidBalances, (candidate) =>
          Boolean(candidate.validators?.length)
        ).pipe(Option.getOrNull)
      : null;
    const validatorAddresses = pluralBalance?.validators?.map(
      (validator) => validator.address
    );
    if (
      validatorAddressesRequired &&
      (!validatorAddresses || validatorAddresses.length === 0)
    ) {
      return null;
    }

    const singularBalance =
      validatorAddressRequired || subnetRequired
        ? EArray.findFirst(facts.stakedOrLiquidBalances, (candidate) =>
            Boolean(candidate.validator)
          ).pipe(Option.getOrNull)
        : null;
    const validator =
      singularBalance?.validator ?? pluralBalance?.validators?.[0];
    if (validatorAddressRequired && !validator?.address) return null;
    const subnetId = subnetRequired ? validator?.subnet?.id : undefined;
    if (subnetRequired && subnetId === undefined) return null;

    return {
      ...(validatorAddresses ? { validatorAddresses } : {}),
      ...(validatorAddressRequired && validator
        ? { validatorAddress: validator.address }
        : {}),
      ...(subnetId === undefined ? {} : { subnetId }),
    };
  })();
  if (!validatorArguments) return null;

  // An exit in Shares redeems a share count.
  const shareBalances =
    getExitUnit(facts.integration, facts.stakedOrLiquidBalances) === "shares"
      ? facts.stakedOrLiquidBalances.filter(
          (balance) => balance.shareToken && !isEncryptedBalance(balance)
        )
      : [];
  const shareToken = shareBalances[0]?.shareToken;
  // An encrypted exit encrypts that share count; it has no plain amount.
  if (
    getYieldActionArg(facts.integration, "exit", "encryptedLegAmounts") &&
    !shareToken
  ) {
    return null;
  }
  const getShareAmountRaw = () => {
    if (!shareToken) return null;
    // Exact share count; converting back could leave dust.
    if (facts.useMaxAmount) {
      return shareBalances.reduce(
        (total, balance) =>
          total + (getVisibleShares(balance)?.amountRaw ?? 0n),
        0n
      );
    }
    // The exit form is denominated in the vault share.
    return toBaseUnits(facts.amount, shareToken.decimals, "truncate");
  };
  const shareAmountRaw = getShareAmountRaw();
  // Below one share unit the encrypted redeem would be zero.
  if (shareAmountRaw === 0n) return null;
  const confidentialArguments =
    shareAmountRaw === null
      ? {}
      : { shareAmountRaw: shareAmountRaw.toString() };

  return {
    gasFeeToken: facts.integration.mechanics.gasFeeToken,
    request: ActionCommand.make({
      address: facts.address,
      arguments: {
        amount: truncateToTokenDecimals(
          facts.amount,
          facts.token.decimals
        ).toFixed(),
        ...(outputToken ? { outputToken } : {}),
        ...(facts.useMaxAmount ? { useMaxAmount: true } : {}),
        ...confidentialArguments,
        ...optionArguments,
        ...validatorArguments,
        ...facts.additionalAddresses,
      },
      yieldId: facts.integration.id,
    }),
  } as const;
};

export const resolvePositionDetailsExitSubmission = ({
  amountValid,
  canMount,
  facts,
  kycBlocking,
  token,
}: {
  readonly amountValid: boolean;
  readonly canMount: boolean;
  readonly facts: PositionDetailsExitFacts | null;
  readonly kycBlocking: boolean;
  readonly token: Token | null;
}) => {
  const prepared = facts ? preparePositionDetailsExitAction(facts) : null;
  return amountValid && canMount && !kycBlocking && prepared && token
    ? ({ _tag: "Start", prepared, token } as const)
    : ({ _tag: "Invalid" } as const);
};

/**
 * The exit to simulate for its network fee: the one submission would start,
 * once its amount can be used.
 */
export const getPositionDetailsExitSimulationCommand = ({
  amountValid,
  facts,
}: {
  readonly amountValid: boolean;
  readonly facts: PositionDetailsExitFacts | null;
}) =>
  amountValid && facts
    ? (preparePositionDetailsExitAction(facts)?.request ?? null)
    : null;

export type PositionPendingActionCommand =
  | Readonly<{
      readonly _tag: "Select";
      readonly pendingAction: PendingAction;
      readonly yieldBalance: EarnBalance;
    }>
  | Readonly<{ readonly _tag: "SubmitValidators" }>;

type ConnectedPendingActionWallet = Readonly<{
  readonly additionalAddresses: AdditionalAddresses | null;
  readonly address: WalletAddress;
}>;

export type PendingActionTelemetry =
  | Readonly<{
      readonly _tag: "PendingActionClicked";
      readonly pendingActionType: PendingAction["type"];
      readonly yieldId: EarnYieldWithProvider["id"];
    }>
  | Readonly<{
      readonly _tag: "ValidatorsSubmitted";
      readonly pendingActionType: PendingAction["type"];
      readonly validators: ReadonlyArray<ValidatorAddress>;
      readonly yieldId: EarnYieldWithProvider["id"];
    }>;

const noSelectedValidators: ReadonlyArray<ValidatorAddress> = [];
const noChosenValidators: ReadonlyArray<EarnValidator> = [];

export const resolvePositionPendingActionDecision = ({
  canMount,
  command,
  integration,
  modal,
  pendingActionOffers,
  pendingActionsState,
  wallet,
}: {
  readonly canMount: boolean;
  readonly command: PositionPendingActionCommand;
  readonly integration: EarnYieldWithProvider | null;
  readonly modal: PendingActionModalState;
  readonly pendingActionOffers: ReadonlyArray<PendingActionOffer<EarnBalance>>;
  readonly pendingActionsState: Parameters<
    typeof preparePendingActionCommand
  >[0]["pendingActionsState"];
  readonly wallet: ConnectedPendingActionWallet | null;
}) => {
  if (!integration) return { _tag: "Unavailable" } as const;

  const requestedSelection = (() => {
    if (command._tag === "Select") {
      return {
        attemptId: null,
        chosenValidators: noChosenValidators,
        pendingAction: command.pendingAction,
        selectedValidators: noSelectedValidators,
        yieldBalance: command.yieldBalance,
      };
    }
    return modal._tag === "Open"
      ? {
          attemptId: modal.attemptId,
          ...modal.pendingAction,
          // The validators chosen in the sheet, which Review names.
          chosenValidators: [...modal.selectedValidators.values()],
          selectedValidators: getPendingActionValidatorAddresses(modal),
        }
      : null;
  })();
  if (!requestedSelection) return { _tag: "Unavailable" } as const;

  const pendingActionKey = getPendingActionStateKey({
    actionType: requestedSelection.pendingAction.type,
    balanceType: requestedSelection.yieldBalance.type,
    passthrough: requestedSelection.pendingAction.passthrough,
    token: requestedSelection.yieldBalance.token,
  });
  const offer = pendingActionOffers.find(
    (candidate) => candidate.key === pendingActionKey
  );
  if (!offer || offer.validation) {
    return { _tag: "Unavailable" } as const;
  }
  const selection = {
    ...requestedSelection,
    pendingAction: offer.pendingAction,
    yieldBalance: offer.yieldBalance,
  };

  const telemetry: PendingActionTelemetry =
    command._tag === "Select"
      ? {
          _tag: "PendingActionClicked",
          pendingActionType: selection.pendingAction.type,
          yieldId: integration.id,
        }
      : {
          _tag: "ValidatorsSubmitted",
          pendingActionType: selection.pendingAction.type,
          validators: selection.selectedValidators,
          yieldId: integration.id,
        };

  if (
    command._tag === "Select" &&
    pendingActionNeedsValidatorSelection(selection.pendingAction)
  ) {
    return {
      _tag: "Open",
      input: {
        pendingAction: selection.pendingAction,
        yieldBalance: selection.yieldBalance,
      },
      telemetry,
    } as const;
  }

  if (!wallet || !canMount) {
    return { _tag: "Unavailable", telemetry } as const;
  }

  const prepared = preparePendingActionCommand({
    additionalAddresses: wallet.additionalAddresses,
    address: wallet.address,
    integration,
    pendingAction: selection.pendingAction,
    pendingActionsState,
    selectedValidators: selection.selectedValidators,
    yieldBalance: selection.yieldBalance,
  });
  if (Result.isFailure(prepared)) {
    return { _tag: "Unavailable", telemetry } as const;
  }

  return {
    _tag: "Start",
    attemptId: selection.attemptId,
    prepared: prepared.success,
    selection,
    telemetry,
  } as const;
};
