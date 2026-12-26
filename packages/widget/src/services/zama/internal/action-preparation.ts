import { Effect, Option } from "effect";
import { isHex } from "viem";

import type { ConfidentialEncryptPreparation } from "../../../domain/earn/confidential-vault.ts";
import {
  getConfidentialChainId,
  planConfidentialEncryption,
  toConfidentialArguments,
} from "../../../domain/earn/confidential.ts";
import { WalletService } from "../../wallet/wallet-service.ts";
import {
  type ConfidentialPreparationApi,
  ConfidentialPreparationError,
} from "../confidential-preparation.ts";
import {
  findUnwrapRequest,
  readUnwrapReceipt,
  readWrappedAmount,
} from "./confidential-contracts.ts";
import type { ZamaSdkAdapter } from "./sdk.ts";
import { toEvmAddress, tryZama, type ZamaError } from "./zama-error.ts";

/** What an EIP-7702 delegated account's code starts with. */
const delegationPrefix = "0xef0100";

const retryableFailure = (error: ZamaError) =>
  new ConfidentialPreparationError({
    cause: error,
    message: `Zama ${error.operation} failed.`,
    retryable: true,
  });

const unpreparable = (message: string, cause: unknown = null) =>
  new ConfidentialPreparationError({ cause, message, retryable: false });

/**
 * Prepares confidential vaults' action commands. `revealTokenBalance` reveals
 * and stores a hidden balance; `sdk` encrypts and decrypts publicly.
 */
export const makeConfidentialPreparation = Effect.fn(
  "makeConfidentialPreparation"
)(function* ({
  revealTokenBalance,
  sdk,
}: {
  readonly revealTokenBalance: ZamaSdkAdapter["decryptTokenBalance"];
  readonly sdk: ZamaSdkAdapter;
}) {
  const wallet = yield* WalletService;

  const isContractAccount = Effect.fn("ZamaService.isContractAccount")(
    function* ({ command, yieldDto }: ConfidentialEncryptPreparation) {
      const chainId = getConfidentialChainId(yieldDto);
      if (chainId === null) return false;
      const client = yield* sdk.getPublicClient(chainId);
      const address = yield* toEvmAddress(command.address, "read-code");
      const code = yield* tryZama("read-code", () =>
        client.getCode({ address })
      );
      return code !== undefined && !code.startsWith(delegationPrefix);
    },
    Effect.mapError(retryableFailure)
  );

  /**
   * A deposit the wallet could never reveal again is not prepared: Zama takes
   * a permit only by the owner's own key, which a contract account has none
   * of. An EIP-7702 delegated account keeps its key.
   */
  const requirePermitSigner = Effect.fn("ZamaService.requirePermitSigner")(
    function* (preparation: ConfidentialEncryptPreparation) {
      if (!preparation.requiresPermitSigner) return;
      const canSignPermit = yield* wallet.canSignPermit.pipe(
        Effect.mapError(
          (cause) =>
            new ConfidentialPreparationError({
              cause,
              message: "Wallet state is unavailable.",
              retryable: true,
            })
        )
      );
      if (!canSignPermit || (yield* isContractAccount(preparation))) {
        return yield* unpreparable(
          "This wallet cannot reveal confidential balances."
        );
      }
    }
  );

  const checkConfidentialBalance: ConfidentialPreparationApi["checkConfidentialBalance"] =
    Effect.fn("ZamaService.checkConfidentialBalance")(function* (preparation) {
      const { amount, balance: spent, command } = preparation;
      if (!spent) return;
      yield* requirePermitSigner(preparation);
      // The balance may have changed since it was revealed. The SDK keeps the
      // owner's permit, so reading it again asks the wallet for nothing.
      const balance = yield* revealTokenBalance({
        chainId: spent.chainId,
        owner: command.address,
        token: spent.token,
      }).pipe(Effect.mapError(retryableFailure));
      if (balance < amount) {
        return yield* unpreparable("Amount exceeds the confidential balance.", {
          amount,
          balance,
        });
      }
    });

  const encryptCommand: ConfidentialPreparationApi["encryptCommand"] =
    Effect.fn("ZamaService.encryptCommand")(function* (preparation) {
      const { amount, command } = preparation;
      const owner = command.address;
      yield* requirePermitSigner(preparation);
      const value = preparation.conversion
        ? yield* readWrappedAmount(sdk, {
            amount,
            conversion: preparation.conversion,
          }).pipe(Effect.mapError(retryableFailure))
        : amount;
      // Below one unit of the wrapper, the approve, wrap and deposit would
      // cost gas and move nothing.
      if (preparation.conversion && value === 0n) {
        return yield* unpreparable(
          "Amount is below the smallest confidential amount.",
          { amount }
        );
      }
      const plan = planConfidentialEncryption({
        instant: preparation.instant,
        intent: preparation.intent,
        value,
        yieldDto: preparation.yieldDto,
      });
      if (!plan) return command;
      const encryption = yield* sdk
        .encrypt({ owner, plan })
        .pipe(Effect.mapError(retryableFailure));
      return {
        ...command,
        arguments: toConfidentialArguments(
          command.arguments ?? {},
          encryption,
          preparation.assetAddress
        ),
      };
    });

  const decryptCommand: ConfidentialPreparationApi["decryptCommand"] = ({
    chainId,
    command,
    handle,
  }) =>
    sdk
      .publicDecrypt({ chainId, owner: command.address, requestId: handle })
      .pipe(
        Effect.mapBoth({
          onSuccess: ({ cleartext, decryptionProof }) => ({
            ...command,
            arguments: {
              ...command.arguments,
              decryptedAmount: cleartext.toString(),
              decryptionProof,
            },
          }),
          onFailure: retryableFailure,
        })
      );

  const readUnwrapRequest: ConfidentialPreparationApi["readUnwrapRequest"] =
    Effect.fn("ZamaService.readUnwrapRequest")(function* ({
      chainId,
      hash,
      owner,
    }) {
      // viem takes hex, and an EVM transaction's hash is in it.
      if (!isHex(hash)) {
        return yield* unpreparable(
          "The unwrap transaction hash is not hex.",
          hash
        );
      }
      const receipt = yield* readUnwrapReceipt(sdk, { chainId, hash }).pipe(
        Effect.mapError(retryableFailure)
      );
      const receiver = yield* toEvmAddress(owner, "read-unwrap-receipt").pipe(
        Effect.mapError((error) =>
          unpreparable("The unwrap owner is not an EVM address.", error)
        )
      );
      const requestId = findUnwrapRequest(receipt, receiver);
      return Option.isSome(requestId)
        ? requestId.value
        : yield* unpreparable("The transaction requested no unwrap.", receipt);
    });

  return {
    checkConfidentialBalance,
    decryptCommand,
    encryptCommand,
    readUnwrapRequest,
  } satisfies ConfidentialPreparationApi;
});
