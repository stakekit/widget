import BigNumber from "bignumber.js";
import { Option, Schema } from "effect";

import type {
  ActionTransaction,
  YieldAction,
  YieldPendingActionType,
} from "../../domain/earn/action-models.ts";
import type { EarnBalance } from "../../domain/earn/balance.ts";
import { isCampaignRewardsBalance } from "../../domain/earn/campaign-rewards.ts";
import type { EarnYield } from "../../domain/earn/yield-schema.ts";
import { isTronNativeStaking } from "../../domain/earn/yield.ts";
import { exactDecimal, sumExact } from "../../domain/finance/exact.ts";
import { isLedgerLiveConnector } from "./internal/adapters/ledger/ledger-live-connector-meta.ts";
import type { NormalizedWalletState } from "./wallet-state.ts";

type YieldIdentity = Pick<EarnYield, "id" | "network">;

/** What the wallet holds in a yield; not up to date, it may hold more. */
type HeldInYield = Readonly<{
  balances: ReadonlyArray<EarnBalance>;
  upToDate: boolean;
}>;

/**
 * Whether the wallet can sign an entry: not into this yield at all, not on top
 * of what it already holds there, or unknown until its holding is read.
 */
export type YieldEntrySupport =
  | "Supported"
  | "TopUpUnsupported"
  | "Unknown"
  | "YieldUnsupported";

/**
 * Which of a yield's actions the connected wallet signs as the API built them.
 * What it doesn't, another wallet app can do with the same account.
 */
export type YieldActionSupport = Readonly<{
  entry: (yieldDto: YieldIdentity, held: HeldInYield) => YieldEntrySupport;
  exit: (yieldDto: YieldIdentity) => boolean;
  pendingAction: (
    yieldDto: YieldIdentity,
    type: YieldPendingActionType
  ) => boolean;
  /** Whether it can sign every step the action still needs signed. */
  continuation: (action: YieldAction) => boolean;
}>;

const everyAction: YieldActionSupport = {
  entry: () => "Supported",
  exit: () => true,
  pendingAction: () => true,
  continuation: () => true,
};

const TronVotes = Schema.Struct({
  raw_data: Schema.Struct({
    contract: Schema.NonEmptyArray(
      Schema.Struct({
        parameter: Schema.Struct({
          value: Schema.Struct({
            votes: Schema.Array(Schema.Struct({ vote_count: Schema.Finite })),
          }),
        }),
      })
    ),
  }),
});
const decodeTronVotes = Schema.decodeUnknownOption(
  Schema.Union([TronVotes, Schema.fromJsonString(TronVotes)])
);

/**
 * A Tron vote replaces every earlier one. Ledger Live is sent votes for the
 * action's own amount, which a top-up's payload exceeds by the earlier stake.
 */
const votesActionAmount = (
  { amount, rawArguments }: YieldAction,
  { unsignedTransaction }: ActionTransaction
) => {
  const counted = rawArguments?.amount ?? amount;
  return (
    counted !== null &&
    Option.exists(decodeTronVotes(unsignedTransaction), ({ raw_data }) =>
      sumExact(
        raw_data.contract[0].parameter.value.votes.map(({ vote_count }) =>
          exactDecimal(vote_count)
        )
      ).isEqualTo(exactDecimal(counted).integerValue(BigNumber.ROUND_FLOOR))
    )
  );
};

const signsTronStep = (action: YieldAction, step: ActionTransaction) => {
  switch (step.type) {
    case "FREEZE_BANDWIDTH":
    case "FREEZE_ENERGY":
    case "CLAIM_REWARDS":
    // Without a resource, which an exit doesn't name, Tron takes bandwidth.
    case "UNFREEZE_LEGACY_BANDWIDTH":
      return true;
    case "VOTE":
      return votesActionAmount(action, step);
    default:
      return false;
  }
};

/**
 * Ledger Live takes its own transactions, not the API's payloads, and
 * `prepare-ledger-live-transaction.ts` builds Tron's from the action's
 * arguments. They lack the votes already cast, and each exit step's resource
 * and amount. It has no mapping for a withdrawal or a contract call, so only
 * native staking works at all. Change this rule with that mapping.
 */
const ledgerLiveActions: YieldActionSupport = {
  entry: ({ id, network }, { balances, upToDate }) => {
    if (network !== "tron") return "Supported";
    if (!isTronNativeStaking(id)) return "YieldUnsupported";
    const staked = sumExact(
      balances
        .filter(
          (balance) =>
            balance.type === "active" ||
            (balance.type === "locked" && !isCampaignRewardsBalance(balance))
        )
        .map(({ amount }) => amount)
    );
    // Each whole TRX staked, voted or not, is one vote the payload adds.
    if (staked.isGreaterThanOrEqualTo(1)) return "TopUpUnsupported";
    return upToDate ? "Supported" : "Unknown";
  },
  // An exit's steps are only known once the API created it.
  exit: ({ network }) => network !== "tron",
  // These votes carry the whole stake as the action's amount.
  pendingAction: ({ id, network }, type) =>
    network !== "tron" ||
    (isTronNativeStaking(id) &&
      (type === "CLAIM_REWARDS" ||
        type === "REVOTE" ||
        type === "VOTE_LOCKED")),
  continuation: (action) =>
    action.transactions.every(
      (step) =>
        step.network !== "tron" ||
        (step.status !== "CREATED" &&
          step.status !== "WAITING_FOR_SIGNATURE") ||
        (isTronNativeStaking(action.yieldId) && signsTronStep(action, step))
    ),
};

export const yieldActionSupport = ({
  connector,
}: Pick<NormalizedWalletState, "connector">): YieldActionSupport =>
  connector !== null && isLedgerLiveConnector(connector)
    ? ledgerLiveActions
    : everyAction;
