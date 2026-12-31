import type { ExitReceiveToken } from "../../../domain/action/rules.ts";
import type {
  ActionCommand,
  ManageActionCommand,
} from "../../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../../domain/earn/balance.ts";
import {
  getPendingActionDecryptHandle,
  isEncryptedBalance,
} from "../../../domain/earn/confidential-vault.ts";
import {
  getPendingActionReturn,
  type TokenAmount,
} from "../../../domain/earn/denomination.ts";
import type { ValidatorAddress } from "../../../domain/identity/identifiers.ts";
import {
  getBalanceValidators,
  getHeldValidators,
} from "../../../domain/portfolio/positions.ts";
import type { Token } from "../../../domain/token/token.ts";
import type { WalletNetwork } from "../../../domain/wallet/network.ts";
import type { ExitReviewIntake } from "../../../domain/yield-flow/exit-review-intake.ts";
import type { ManageReviewIntake } from "../../../domain/yield-flow/manage-review-intake.ts";

/**
 * The Manage intake of a pending action prepared on a balance, as its
 * Review's search carries it (spec §5): an encrypted balance's amount is
 * unknown here, an unfinished instant exit carries the handle its Decrypt
 * step reveals, a cancel names what it returns, and a Redelegation the
 * validators it moves to.
 */
export const manageReviewIntake = ({
  balance,
  network,
  prepared,
  redelegatesTo = [],
}: {
  readonly balance: EarnBalance;
  /** The network of the Wallet Scope Owner, with the command's address. */
  readonly network: WalletNetwork;
  readonly prepared: Readonly<{
    amount: TokenAmount | null;
    command: ManageActionCommand;
  }>;
  readonly redelegatesTo?: ReadonlyArray<ValidatorAddress>;
}): ManageReviewIntake => ({
  request: prepared.command,
  balanceType: balance.type,
  amount:
    prepared.amount === null
      ? null
      : {
          amount: prepared.amount.amount.toString(10),
          token: prepared.amount.token,
        },
  balanceHidden: isEncryptedBalance(balance),
  cancelReturnToken:
    getPendingActionReturn(prepared.command.action, balance)?.token ?? null,
  confidentialHandle:
    getPendingActionDecryptHandle(balance, prepared.command.action) ?? null,
  interactedToken: balance.token,
  validatorAddresses: getBalanceValidators(balance).map(
    (validator) => validator.address
  ),
  redelegatesTo,
  network,
});

/** The Exit intake of a position's exit, as its Review's search carries it. */
export const exitReviewIntake = ({
  balances,
  network,
  receiveToken,
  request,
  unstakeToken,
}: {
  /** The position's active balances, whose validators the exit leaves. */
  readonly balances: ReadonlyArray<EarnBalance>;
  readonly network: WalletNetwork;
  readonly receiveToken: ExitReceiveToken | null;
  readonly request: ActionCommand;
  readonly unstakeToken: Token;
}): ExitReviewIntake => ({
  request,
  unstakeToken,
  receiveToken:
    receiveToken === null
      ? null
      : { address: receiveToken.address, symbol: receiveToken.symbol },
  validatorAddresses: getHeldValidators(balances).map(({ address }) => address),
  network,
});
