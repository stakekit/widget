import { Schema } from "effect";

import { TokenAddress } from "../../../domain/identity/identifiers.ts";
import { ActionSimulation } from "../../../queries/action-simulation/action-simulation.ts";
import { yieldActionSupport } from "../../../services/wallet/yield-action-support.ts";
import type { KycStatusResult } from "../../kyc/index.ts";
import type { WalletShare } from "../../wallet/index.ts";
import {
  emptyPositionExitForm,
  positionExit,
  type PositionExitForm,
} from "../model/position-exit.ts";
import { connectedWallet, positionKyc } from "./position-amount.ts";
import type { PositionActionFacts } from "./position-details-source.ts";

export const exitMessages = {
  ChangedExitAmount: { value: Schema.String },
  PressedExitMax: {},
  PressedExit: {},
  PressedRetryPosition: {},
  ToggledExitBalancePrecision: {},
  OpenedExitSources: {},
  ClosedExitSources: {},
  SelectedExitSource: { exitSource: TokenAddress },
  OpenedReceiveTokens: {},
  ClosedReceiveTokens: {},
  SearchedReceiveTokens: { value: Schema.String },
  SelectedReceiveToken: { address: TokenAddress },
  PressedReveal: {},
};

export const ExitControls = Schema.Struct({
  exitSourcesOpen: Schema.Boolean,
  /** The balance to exit shows at full precision. */
  exitBalanceExpanded: Schema.Boolean,
  receiveTokensOpen: Schema.Boolean,
  receiveTokenSearch: Schema.String,
});

export const closedReceiveTokens = {
  receiveTokensOpen: false,
  receiveTokenSearch: "",
} as const;

export const initialExit = {
  exit: emptyPositionExitForm,
  exitSourcesOpen: false,
  exitBalanceExpanded: false,
  ...closedReceiveTokens,
};

type ExitCurrent = Readonly<{
  props: Readonly<{
    position: Pick<
      PositionActionFacts,
      "integration" | "balancesByType" | "upToDate"
    >;
  }>;
  model: Readonly<{ exit: PositionExitForm }>;
  reads: Readonly<{
    wallet: WalletShare;
    instance: Readonly<{ configuration: Readonly<{ hideGasFee: boolean }> }>;
  }>;
  queries: Readonly<{ kycStatus?: KycStatusResult }>;
}>;

/** The exit's form; null also when the wallet can't sign one. */
export const exitOf = (
  current: ExitCurrent,
  gate = positionKyc.resolve(current)
) => {
  const { integration, balancesByType, upToDate } = current.props.position;
  if (
    integration !== null &&
    !yieldActionSupport(current.reads.wallet.connection).exit(integration)
  ) {
    return null;
  }
  return positionExit({
    integration,
    balancesByType,
    form: current.model.exit,
    kycBlocking: gate.blocking,
    upToDate,
    wallet: connectedWallet(current.reads.wallet),
  });
};

export const exitQueries = {
  exitFee: {
    query: ActionSimulation,
    // An estimate is only its own amount's.
    dropPrevious: true,
    args: (current: ExitCurrent) => {
      if (current.reads.instance.configuration.hideGasFee) return undefined;
      const command = exitOf(current)?.simulation ?? null;
      return command === null
        ? undefined
        : { command, intent: "exit" as const };
    },
  },
};
