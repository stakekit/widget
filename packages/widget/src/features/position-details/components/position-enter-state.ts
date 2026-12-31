import { Effect, Schema } from "effect";
import { Command } from "effect/ui";

import { TronResource } from "../../../domain/earn/tron-resource.ts";
import { tokenString } from "../../../domain/token/token.ts";
import {
  WalletScopeOwnerArgs,
  walletScopeOwnerArgs,
} from "../../../queries/conventions.ts";
import { heldInYield } from "../../../queries/earn-positions/earn-positions.ts";
import { TokenBalances } from "../../../queries/token-balances/token-balances.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import { identityMemo } from "../../../shared/identity-memo.ts";
import type { KycStatusResult } from "../../kyc/index.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  EntryBalanceReveal,
  type YieldEntryContext,
} from "../../yield-entry/index.ts";
import { EntryAmountPanel } from "../../yield-entry/views.ts";
import {
  canEnterPosition,
  emptyPositionEnterForm,
  positionEnter,
  type PositionEnterInput,
} from "../model/position-enter.ts";
import { positionKyc } from "./position-amount.ts";
import {
  walletScope,
  type PositionActionFacts,
} from "./position-details-source.ts";

export const enterMessages = {
  ChangedEnterAmount: { value: Schema.String },
  PressedEnterMax: {},
  PressedEnterMin: {},
  OpenedEnterTokens: {},
  ClosedEnterTokens: {},
  SelectedEnterToken: { id: Schema.String },
  ChangedTronOpen: { open: Schema.Boolean },
  SelectedTronResource: { value: TronResource },
  PressedEnter: {},
  PressedRevealTokenBalance: {},
  PressedHideTokenBalance: {},
  EndedTokenReveal: { reveal: EntryBalanceReveal },
  ToggledBalancePrecision: {},
  PressedRetryBalance: {},
};

export const EnterControls = Schema.Struct({
  enterTokensOpen: Schema.Boolean,
  tronOpen: Schema.Boolean,
  /** Where revealing a confidential entry token's balance stands. */
  tokenReveal: EntryBalanceReveal,
  /** The entry token's balance shows at full precision. */
  balanceExpanded: Schema.Boolean,
});

export const initialEnter = {
  enter: emptyPositionEnterForm,
  enterTokensOpen: false,
  tronOpen: false,
  tokenReveal: "idle",
  balanceExpanded: false,
} as const;

export type EntryQueries = Omit<
  YieldEntryContext["queries"],
  "positions" | "campaignRewards"
> &
  Readonly<{
    tokenBalances?: NonNullable<PositionEnterInput["tokenBalances"]>;
  }>;

/**
 * Whether the position can be entered further: "WalletUnsupported" when only
 * the wallet stands in the way.
 */
export const enterSupport = (
  { integration, balances, entryReads }: EnterCurrent["props"]["position"],
  { connection }: Pick<WalletShare, "connection">
): "Closed" | "Open" | "WalletUnsupported" => {
  if (integration === null || !canEnterPosition(integration, balances)) {
    return "Closed";
  }
  const support = yieldActionSupport(connection).entry(
    integration,
    heldInYield(entryReads.positions, integration.id)
  );
  // An entry whose support is unknown says so in its own form.
  return support === "Supported" || support === "Unknown"
    ? "Open"
    : "WalletUnsupported";
};

/** Query arguments, view and submission use the same top-up projection. */
const entryFor = identityMemo(
  (
    queries: EntryQueries,
    form: PositionEnterInput["form"],
    position: EnterCurrent["props"]["position"],
    wallet: YieldEntryContext["wallet"],
    configuration: YieldEntryContext["configuration"],
    blocking: boolean,
    loading: boolean
  ) => {
    const { integration, balances, campaign, entryReads } = position;
    if (integration === null || enterSupport(position, wallet) !== "Open") {
      return null;
    }
    return positionEnter({
      integration,
      balances,
      form,
      tokenBalances: queries.tokenBalances,
      // Effect UI exposes query results as inherited getters. Spreading them
      // loses the results; reading them eagerly can evaluate a query's own args.
      queries: {
        ...entryReads,
        get revealed() {
          return queries.revealed;
        },
        get entryPrices() {
          return queries.entryPrices;
        },
        get feeSimulation() {
          return queries.feeSimulation;
        },
        get reserveSimulation() {
          return queries.reserveSimulation;
        },
      },
      wallet,
      configuration,
      kyc: { blocking, loading },
      campaign,
    });
  }
);

type EnterCurrent = Readonly<{
  props: Readonly<{
    position: Pick<
      PositionActionFacts,
      "integration" | "balances" | "campaign" | "entryReads"
    >;
  }>;
  model: Readonly<{ enter: PositionEnterInput["form"] }>;
  reads: Readonly<{
    wallet: WalletShare;
    instance: Readonly<{ configuration: YieldEntryContext["configuration"] }>;
  }>;
  queries: EntryQueries & Readonly<{ kycStatus?: KycStatusResult }>;
}>;

export const enterOf = (
  current: EnterCurrent,
  gate = positionKyc.resolve(current)
) =>
  entryFor(
    current.queries,
    current.model.enter,
    current.props.position,
    current.reads.wallet,
    current.reads.instance.configuration,
    gate.blocking,
    gate.loading
  );

/** Scans the wallet's tokens again. */
export class RetryTokenBalances extends Command.Service<RetryTokenBalances>()(
  "@stakekit/widget/features/position-details/RetryTokenBalances",
  {
    args: WalletScopeOwnerArgs,
    invalidates: (owner) => [TokenBalances.entry(owner)],
  }
) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

export const enterQueries = {
  tokenBalances: {
    query: TokenBalances,
    dropPrevious: true,
    args: ({ props, reads }: EnterCurrent) => {
      const scope = walletScope(reads.wallet);
      return scope !== null &&
        enterSupport(props.position, reads.wallet) === "Open"
        ? walletScopeOwnerArgs(scope)
        : undefined;
    },
  },
  ...EntryAmountPanel.queries(
    (current: EnterCurrent) => enterOf(current)?.entry ?? null
  ),
};

/** An amount in the previous token means nothing in the new one. */
export const selectEnterToken = (current: EnterCurrent, id: string) => {
  const option = enterOf(current)?.tokenOptions.find(
    (candidate) => tokenString(candidate.token) === id
  );
  return option === undefined
    ? null
    : {
        ...current.model.enter,
        amount: null,
        useMax: false,
        token: option.token,
      };
};
