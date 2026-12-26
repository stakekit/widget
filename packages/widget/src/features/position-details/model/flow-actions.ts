import type BigNumber from "bignumber.js";
import { Array as EArray, Option } from "effect";

import {
  isPendingActionValidatorAddressesRequired,
  isPendingActionValidatorAddressRequired,
} from "../../../domain/action/pending-action.ts";
import type { ExitReceiveToken } from "../../../domain/action/rules.ts";
import {
  ActionCommand,
  type PendingAction,
} from "../../../domain/earn/action-models.ts";
import {
  type EarnBalance,
  getVisibleShares,
} from "../../../domain/earn/balance.ts";
import { isEncryptedBalance } from "../../../domain/earn/confidential-vault.ts";
import { getExitUnit } from "../../../domain/earn/denomination.ts";
import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldActionArg } from "../../../domain/earn/yield.ts";
import { toBaseUnits } from "../../../domain/finance/base-units.ts";
import { truncateToTokenDecimals } from "../../../domain/finance/exact.ts";
import type {
  TokenAddress,
  WalletAddress,
} from "../../../domain/identity/identifiers.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { AdditionalAddresses } from "../../../domain/wallet/address.ts";

/** A pending action that runs only once its validators are chosen. */
export const pendingActionNeedsValidatorSelection = (
  pendingAction: PendingAction
): boolean =>
  isPendingActionValidatorAddressesRequired(pendingAction) ||
  isPendingActionValidatorAddressRequired(pendingAction);

/**
 * `Unavailable` when something an exit has to name isn't known, whatever its
 * amount, such as the staked token it takes or the validator it leaves.
 */
type PositionExitSubmission =
  | Readonly<{
      _tag: "Start";
      prepared: Readonly<{
        gasFeeToken: Token;
        request: typeof ActionCommand.Type;
      }>;
      token: Token;
    }>
  | Readonly<{ _tag: "Invalid" }>
  | Readonly<{ _tag: "Unavailable" }>;

type PositionDetailsExitFacts = Readonly<{
  readonly additionalAddresses: AdditionalAddresses | null;
  readonly address: WalletAddress;
  readonly amount: BigNumber;
  /** The staked token the exit takes, for a yield that has it named. */
  readonly inputToken: TokenAddress | null;
  readonly integration: EarnYieldWithProvider;
  readonly receiveToken: ExitReceiveToken | null;
  readonly stakedOrLiquidBalances: ReadonlyArray<EarnBalance>;
  readonly token: Token;
  readonly useMaxAmount: boolean;
}>;

/** What an exit names besides its amount. */
type ResolvedExit = Readonly<{
  arguments: Partial<NonNullable<ActionCommand["arguments"]>>;
  /** The balances an exit in Shares redeems, and their share token. */
  shareBalances: ReadonlyArray<EarnBalance>;
  shareToken: Token | undefined;
}>;

/** Null while something the exit requires isn't known. */
const resolveExitArguments = (
  facts: Pick<
    PositionDetailsExitFacts,
    "inputToken" | "integration" | "receiveToken" | "stakedOrLiquidBalances"
  >
): ResolvedExit | null => {
  const outputToken = facts.receiveToken?.address;
  if (
    getYieldActionArg(facts.integration, "exit", "outputToken")?.required &&
    !outputToken
  ) {
    return null;
  }
  if (
    getYieldActionArg(facts.integration, "exit", "inputToken")?.required &&
    !facts.inputToken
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

  return {
    shareBalances,
    shareToken,
    arguments: {
      ...(facts.inputToken ? { inputToken: facts.inputToken } : {}),
      ...(outputToken ? { outputToken } : {}),
      ...optionArguments,
      ...validatorArguments,
    },
  };
};

const preparePositionDetailsExitAction = (
  facts: PositionDetailsExitFacts,
  { arguments: named, shareBalances, shareToken }: ResolvedExit
) => {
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
        ...(facts.useMaxAmount ? { useMaxAmount: true } : {}),
        ...confidentialArguments,
        ...named,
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
}): PositionExitSubmission => {
  if (!facts) return { _tag: "Invalid" };
  const resolved = resolveExitArguments(facts);
  if (!resolved) return { _tag: "Unavailable" };
  const prepared = preparePositionDetailsExitAction(facts, resolved);
  return amountValid && canMount && !kycBlocking && prepared && token
    ? { _tag: "Start", prepared, token }
    : { _tag: "Invalid" };
};
