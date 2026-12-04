import { fromHex } from "@cosmjs/encoding";
import type { RawCosmosTransaction } from "@ledgerhq/wallet-api-core";
import type { Coin } from "cosmjs-types/cosmos/base/v1beta1/coin";
import { MsgWithdrawDelegatorReward } from "cosmjs-types/cosmos/distribution/v1beta1/tx";
import {
  MsgBeginRedelegate,
  MsgDelegate,
  MsgUndelegate,
} from "cosmjs-types/cosmos/staking/v1beta1/tx";
import { AuthInfo, SignDoc, TxBody } from "cosmjs-types/cosmos/tx/v1beta1/tx";
import { Result } from "effect";

import type { LedgerLiveNetwork } from "../../../../../domain/wallet/ledger-live-networks";
import {
  getProtocolChainIdentity,
  type WalletCosmosNetwork,
} from "../../../../../domain/wallet/network";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

type LedgerLiveCosmosNetwork = Extract<LedgerLiveNetwork, WalletCosmosNetwork>;

/**
 * The base denom Ledger Live builds each Cosmos network's messages and fees
 * in: its currency's smallest unit (`ledger-live`
 * `domain/entity/currency-crypto/src/currencies`).
 */
const cosmosBaseDenoms = {
  cosmos: "uatom",
  cronos: "basecro",
  osmosis: "uosmo",
  coreum: "ucore",
  axelar: "uaxl",
  secret: "uscrt",
  desmos: "udsm",
  persistence: "uxprt",
  dydx: "adydx",
  injective: "inj",
  mantra: "amantra",
} as const satisfies Record<LedgerLiveCosmosNetwork, string>;

const isLedgerLiveCosmosNetwork = (
  network: string
): network is LedgerLiveCosmosNetwork =>
  Object.hasOwn(cosmosBaseDenoms, network);

type CosmosMessage =
  | { readonly type: "delegate"; readonly value: MsgDelegate }
  | { readonly type: "undelegate"; readonly value: MsgUndelegate }
  | { readonly type: "redelegate"; readonly value: MsgBeginRedelegate }
  | { readonly type: "withdraw"; readonly value: MsgWithdrawDelegatorReward };

type DecodedSignDoc = {
  readonly chainId: string;
  readonly body: TxBody;
  readonly authInfo: AuthInfo;
};

/**
 * Maps a Yield API Cosmos payload (hex protobuf `SignDoc`) onto the Ledger
 * Live Cosmos mode that rebuilds the same messages. Ledger Live builds its own
 * transaction from these fields and acts on one validator, so anything it would
 * not reproduce is refused: other messages (including a deposit fee
 * `MsgSend`), several validators, any denom other than the network's base
 * denom, fee grants, timeouts and extension options.
 */
export const convertCosmosLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  network,
  unsignedTransaction,
}) => {
  if (!isLedgerLiveCosmosNetwork(network)) {
    return Result.fail(`${network} is not a Ledger Live Cosmos network`);
  }
  const baseDenom = cosmosBaseDenoms[network];

  return decodeSignDoc(unsignedTransaction).pipe(
    Result.flatMap(({ chainId, body, authInfo }) => {
      const expectedChainId = getProtocolChainIdentity(network).chainId;
      if (chainId !== expectedChainId) {
        return Result.fail(
          `Cosmos SignDoc is for chain ${chainId}, expected ${expectedChainId}`
        );
      }
      if (
        body.timeoutHeight !== 0n ||
        body.extensionOptions.length > 0 ||
        body.nonCriticalExtensionOptions.length > 0
      ) {
        return Result.fail(
          "Cosmos transactions with a timeout or extension options are not supported"
        );
      }

      return Result.all({
        messages: Result.all(body.messages.map(decodeMessage)),
        fee: toLedgerFee(authInfo),
      }).pipe(
        Result.flatMap(({ messages, fee }) =>
          toLedgerMode(messages).pipe(
            Result.flatMap((tx) => {
              if (tx.denom !== undefined && tx.denom !== baseDenom) {
                return Result.fail(
                  `Cosmos staking denom ${tx.denom} is not ${network}'s ${baseDenom}`
                );
              }
              if (fee.denom !== undefined && fee.denom !== baseDenom) {
                return Result.fail(
                  `Cosmos fee denom ${fee.denom} is not ${network}'s ${baseDenom}`
                );
              }

              return Result.succeed<RawCosmosTransaction>({
                ...tx.transaction,
                ...(body.memo === "" ? {} : { memo: body.memo }),
                ...fee.fields,
              });
            })
          )
        )
      );
    })
  );
};

const decodeSignDoc = (
  unsignedTransaction: string
): Result.Result<DecodedSignDoc, string> =>
  Result.try({
    try: () => {
      if (!/^(?:[0-9a-f]{2})+$/iu.test(unsignedTransaction)) {
        throw new Error("not hex");
      }
      const signDoc = SignDoc.decode(fromHex(unsignedTransaction));

      return {
        chainId: signDoc.chainId,
        body: TxBody.decode(signDoc.bodyBytes),
        authInfo: AuthInfo.decode(signDoc.authInfoBytes),
      };
    },
    catch: () => "Invalid Cosmos SignDoc",
  });

const decodeMessage = ({
  typeUrl,
  value,
}: {
  typeUrl: string;
  value: Uint8Array;
}): Result.Result<CosmosMessage, string> => {
  const decodeNested = (decode: () => CosmosMessage) =>
    Result.try({
      try: decode,
      catch: () => `Invalid Cosmos message: ${typeUrl}`,
    });

  switch (typeUrl) {
    case MsgDelegate.typeUrl:
      return decodeNested(() => ({
        type: "delegate",
        value: MsgDelegate.decode(value),
      }));
    case MsgUndelegate.typeUrl:
      return decodeNested(() => ({
        type: "undelegate",
        value: MsgUndelegate.decode(value),
      }));
    case MsgBeginRedelegate.typeUrl:
      return decodeNested(() => ({
        type: "redelegate",
        value: MsgBeginRedelegate.decode(value),
      }));
    case MsgWithdrawDelegatorReward.typeUrl:
      return decodeNested(() => ({
        type: "withdraw",
        value: MsgWithdrawDelegatorReward.decode(value),
      }));
    case "/cosmos.bank.v1beta1.MsgSend":
      return Result.fail(
        "Cosmos transactions with a transfer (deposit fee) are not supported"
      );
    default:
      return Result.fail(`Unsupported Cosmos message: ${typeUrl}`);
  }
};

type LedgerMode = {
  readonly transaction: RawCosmosTransaction;
  /** Denom of the staked amount; absent when the messages move no tokens. */
  readonly denom: string | undefined;
};

const toLedgerMode = (
  messages: ReadonlyArray<CosmosMessage>
): Result.Result<LedgerMode, string> => {
  const [first, second] = messages;

  if (messages.length === 1 && first !== undefined) {
    switch (first.type) {
      case "delegate":
      case "undelegate":
        return stakedAmount(first.value.amount).pipe(
          Result.map((amount) => ({
            denom: amount.denom,
            transaction: {
              family: "cosmos",
              mode: first.type,
              amount: amount.amount,
              recipient: first.value.validatorAddress,
              validators: [
                {
                  address: first.value.validatorAddress,
                  amount: amount.amount,
                },
              ],
            },
          }))
        );
      case "redelegate":
        return stakedAmount(first.value.amount).pipe(
          Result.map((amount) => ({
            denom: amount.denom,
            transaction: {
              family: "cosmos",
              mode: "redelegate",
              amount: amount.amount,
              recipient: first.value.validatorDstAddress,
              validators: [
                {
                  address: first.value.validatorDstAddress,
                  amount: amount.amount,
                },
              ],
              sourceValidator: first.value.validatorSrcAddress,
            },
          }))
        );
      case "withdraw":
        return Result.succeed({
          denom: undefined,
          transaction: {
            family: "cosmos",
            mode: "claimReward",
            amount: "0",
            recipient: first.value.validatorAddress,
            validators: [
              { address: first.value.validatorAddress, amount: "0" },
            ],
          },
        });
    }
  }

  if (
    messages.length === 2 &&
    first?.type === "withdraw" &&
    second?.type === "delegate" &&
    first.value.validatorAddress === second.value.validatorAddress &&
    first.value.delegatorAddress === second.value.delegatorAddress
  ) {
    const validator = second.value.validatorAddress;

    return stakedAmount(second.value.amount).pipe(
      Result.map((amount) => ({
        denom: amount.denom,
        transaction: {
          family: "cosmos",
          mode: "claimRewardCompound",
          amount: amount.amount,
          recipient: validator,
          validators: [{ address: validator, amount: amount.amount }],
        },
      }))
    );
  }

  return Result.fail(
    `Unsupported Cosmos message combination: ${messages.map(({ type }) => type).join(", ") || "none"}`
  );
};

/** Ledger Live drops a zero-amount staking message, so only positive amounts map. */
const stakedAmount = (coin: Coin | undefined): Result.Result<Coin, string> =>
  coin !== undefined && /^[1-9]\d*$/u.test(coin.amount)
    ? Result.succeed(coin)
    : Result.fail("Cosmos staking message has no positive amount");

type LedgerFee = {
  readonly fields: Pick<RawCosmosTransaction, "fees" | "gas">;
  readonly denom: string | undefined;
};

/**
 * The payload's fee and gas limit in base units, each only when non-zero, so
 * Ledger Live estimates whatever the payload leaves out.
 */
const toLedgerFee = ({ fee }: AuthInfo): Result.Result<LedgerFee, string> => {
  if (fee === undefined) {
    return Result.succeed({ fields: {}, denom: undefined });
  }
  if (fee.payer !== "" || fee.granter !== "") {
    return Result.fail(
      "Cosmos transactions with a fee payer or granter are not supported"
    );
  }

  const coins = fee.amount.filter(({ amount }) => !/^0*$/u.test(amount));
  const [coin] = coins;
  if (coins.length > 1) {
    return Result.fail("Cosmos fee in several denoms is not supported");
  }

  return Result.succeed({
    denom: coin?.denom,
    fields: {
      ...(coin === undefined ? {} : { fees: coin.amount }),
      ...(fee.gasLimit === 0n ? {} : { gas: fee.gasLimit.toString() }),
    },
  });
};
