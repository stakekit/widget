import type { RawCeloTransaction } from "@ledgerhq/wallet-api-core";
import { Result } from "effect";
import {
  type Abi,
  type DecodeFunctionDataReturnType,
  decodeFunctionData,
  type Hex,
  parseAbi,
} from "viem";

import { decodeEvmLedgerPayload } from "./evm-ledger-transaction";
import type { ConvertToLedgerLiveTransaction } from "./ledger-live-conversion";

/**
 * Celo core contracts `celo-celo-native-staking` calls, with the staking
 * functions of the ABIs it encodes them with. Ledger Live rebuilds each call
 * from a `mode` against the same contracts, so these are the only calls that
 * map onto a Ledger Live Celo transaction.
 */
const celoCoreContracts = [
  {
    address: "0x7d21685c17607338b313a7174bab6620bad0aab7",
    abi: parseAbi(["function createAccount() returns (bool)"]),
  },
  {
    address: "0x6cc083aed9e3ebe302a6336dbc7c921c9f03349e",
    abi: parseAbi([
      "function lock() payable",
      "function unlock(uint256 value)",
      "function withdraw(uint256 index)",
    ]),
  },
  {
    address: "0x8d6677192144292870907e3fa8a5527fe55a7ff6",
    abi: parseAbi([
      "function vote(address group, uint256 value, address lesser, address greater) returns (bool)",
      "function activate(address group) returns (bool)",
      "function revokePending(address group, uint256 value, address lesser, address greater, uint256 index) returns (bool)",
      "function revokeActive(address group, uint256 value, address lesser, address greater, uint256 index) returns (bool)",
    ]),
  },
] as const satisfies ReadonlyArray<{ address: string; abi: Abi }>;

type CeloCall = DecodeFunctionDataReturnType<
  (typeof celoCoreContracts)[number]["abi"]
>;

/** `decodeFunctionData` throws on calldata outside the ABI. */
const decodeCeloCall = (to: string, data: Hex): CeloCall | undefined => {
  const contract = celoCoreContracts.find(
    ({ address }) => address === to.toLowerCase()
  );
  if (contract === undefined) return undefined;

  try {
    return decodeFunctionData({ abi: contract.abi, data });
  } catch {
    return undefined;
  }
};

type CeloMode = Pick<RawCeloTransaction, "mode" | "amount" | "recipient"> &
  Partial<Pick<RawCeloTransaction, "index">>;

/**
 * Lesser/greater neighbours and a revoke's group position are chain state
 * Ledger Live reads itself when it rebuilds the call; a revoke's `index` is
 * Ledger Live's pending (0) / active (1) vote marker, not that position.
 */
const toCeloMode = (
  call: CeloCall,
  to: string,
  value: bigint
): CeloMode | string => {
  switch (call.functionName) {
    case "createAccount":
      return { mode: "register", amount: "0", recipient: to };
    case "lock":
      return { mode: "lock", amount: value.toString(), recipient: to };
    case "unlock":
      return { mode: "unlock", amount: call.args[0].toString(), recipient: to };
    case "withdraw": {
      const index = Number(call.args[0]);
      return Number.isSafeInteger(index)
        ? { mode: "withdraw", amount: "0", recipient: to, index }
        : "Celo withdrawal index is out of range";
    }
    case "vote":
      return {
        mode: "vote",
        amount: call.args[1].toString(),
        recipient: call.args[0],
      };
    case "activate":
      return { mode: "activate", amount: "0", recipient: call.args[0] };
    case "revokePending":
    case "revokeActive":
      return {
        mode: "revoke",
        amount: call.args[1].toString(),
        recipient: call.args[0],
        index: call.functionName === "revokePending" ? 0 : 1,
      };
  }
};

/**
 * Maps the Yield API's Celo payload (an EVM call to a Celo core contract) onto
 * Ledger Live's `celo` family, whose transactions carry a `mode` instead of
 * calldata. Fees are omitted: the `celo` schema carries no gas price or limit,
 * and Ledger Live estimates gas for the call it rebuilds.
 */
export const convertCeloLedgerTransaction: ConvertToLedgerLiveTransaction = ({
  network,
  unsignedTransaction,
}) => {
  if (network !== "celo") {
    return Result.fail(`${network} is not a Ledger Live celo network`);
  }

  return decodeEvmLedgerPayload({ network, unsignedTransaction }).pipe(
    Result.flatMap((tx) => {
      const call = decodeCeloCall(tx.to, tx.data);
      if (call === undefined) {
        return Result.fail(
          "Celo payload is not a staking call Ledger Live can express"
        );
      }

      const value = tx.value ?? 0n;
      if (call.functionName !== "lock" && value !== 0n) {
        return Result.fail(`Celo ${call.functionName} must not carry value`);
      }

      const mode = toCeloMode(call, tx.to, value);
      if (typeof mode === "string") return Result.fail(mode);

      const transaction: RawCeloTransaction = { family: "celo", ...mode };
      return Result.succeed(transaction);
    })
  );
};
