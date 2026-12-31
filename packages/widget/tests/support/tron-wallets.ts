import { Schema } from "effect";

import {
  type EarnBalance,
  EarnPosition,
} from "../../src/domain/earn/balance.ts";
import {
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../fixtures/index.ts";
import { connectedWallet, mockConnector, walletShare } from "./wallet.ts";

export const tronAddress = "TXRqZPuvcZMGwzZyJpekueL6nPa6uPPNTW";

const trx = {
  name: "Tron",
  symbol: "TRX",
  decimals: 6,
  network: "tron",
} as const;

const validator = yieldApiValidatorFixture({
  address: "TLyqzVGLV1srkB7dToTAEqgDSfPtXRJZYH",
  name: "Everstake",
});

const amountField = {
  name: "amount",
  label: "Amount",
  type: "string",
  required: true,
} as const;

/** Tron's native staking, with the arguments the API asks for. */
export const tronStaking = yieldApiYieldFixture({
  id: "tron-trx-native-staking",
  token: trx,
  mechanics: {
    ...yieldApiYieldDtoFixture({ token: trx }).mechanics,
    requiresValidatorSelection: true,
    arguments: {
      enter: {
        fields: [
          amountField,
          {
            name: "validatorAddresses",
            label: "Validators",
            type: "string",
            required: true,
            isArray: true,
          },
          {
            name: "tronResource",
            label: "Resource",
            type: "enum",
            required: true,
            options: ["ENERGY", "BANDWIDTH"],
          },
        ],
      },
      exit: { fields: [amountField] },
    },
  },
});

/** JustLend's staked TRX, each of whose steps is a contract call. */
export const tronLiquidStaking = yieldApiYieldFixture({
  id: "tron-trx-strx-staking",
  token: trx,
  mechanics: {
    ...yieldApiYieldDtoFixture({ token: trx }).mechanics,
    arguments: {
      enter: { fields: [amountField] },
      exit: { fields: [amountField] },
    },
  },
});

type BalanceInput = typeof EarnBalance.Encoded;

export const tronBalance = (overrides: Partial<BalanceInput>): BalanceInput =>
  yieldBalanceFixture({ address: tronAddress, token: trx, ...overrides });

const manage = (
  type:
    | "CLAIM_REWARDS"
    | "REVOTE"
    | "UNLOCK_LOCKED"
    | "VOTE_LOCKED"
    | "WITHDRAW"
) => ({
  intent: "manage" as const,
  passthrough: type.toLowerCase(),
  type,
  ...(type === "REVOTE" || type === "VOTE_LOCKED"
    ? {
        arguments: {
          fields: [
            {
              name: "validatorAddresses" as const,
              label: "Validators",
              type: "string" as const,
              required: true,
              isArray: true,
            },
          ],
        },
      }
    : {}),
});

/** 10,000 TRX voted, as the API reports a stake, with its Revote. */
export const votedBalance = tronBalance({
  amount: "10000",
  type: "active",
  validators: [validator],
  pendingActions: [manage("REVOTE")],
});

/** Staked TRX without votes. */
export const lockedBalance = (amount: string) =>
  tronBalance({
    amount,
    type: "locked",
    pendingActions: [manage("UNLOCK_LOCKED"), manage("VOTE_LOCKED")],
  });

export const withdrawableBalance = tronBalance({
  amount: "50",
  type: "withdrawable",
  pendingActions: [manage("WITHDRAW")],
});

export const rewardsBalance = tronBalance({
  amount: "3",
  type: "claimable",
  pendingActions: [manage("CLAIM_REWARDS")],
});

export const tronPosition = (
  balances: ReadonlyArray<BalanceInput>,
  yieldId: string = tronStaking.id
) =>
  Schema.decodeSync(EarnPosition)({
    yieldId,
    balances,
    outputTokenBalance: null,
  });

const tronWallet = {
  ...connectedWallet({ address: tronAddress }),
  network: "tron",
} as const;

/** A Tron account in Ledger Live, and the same one in another wallet. */
export const ledgerLiveTron = walletShare({
  ...tronWallet,
  isLedgerLive: true,
  connector: { ...mockConnector, id: "ledgerLive", name: "Ledger Live" },
});
export const otherTronWallet = walletShare(tronWallet);
