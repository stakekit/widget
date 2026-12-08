import { describe, expect, it, vi } from "@effect/vitest";
import BigNumber from "bignumber.js";
import { Deferred, Effect, Layer, Option, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import type { Mock } from "vitest";

import { getPendingActionStateKey } from "../../../src/domain/action/action-command";
import { EarnBalance } from "../../../src/domain/earn/balance";
import {
  TokenAddress,
  WalletAddress,
} from "../../../src/domain/identity/identifiers";
import { WalletScopeKey } from "../../../src/domain/wallet/wallet-scope";
import { resolvePositionDetailsExitSubmission } from "../../../src/features/position-details/model/flow-actions";
import { positionDetailsExitActions } from "../../../src/features/position-details/state/actions/exit";
import { positionDetailsPendingActions } from "../../../src/features/position-details/state/actions/pending-action";
import {
  hidePositionDetailsBalancesAtom,
  revealPositionDetailsBalancesAtom,
  revealPositionDetailsBalancesStatusAtom,
} from "../../../src/features/position-details/state/actions/reveal";
import { positionDetailsViewAtom } from "../../../src/features/position-details/state/details-view";
import {
  makePositionDetailsWorkflowState,
  PositionDetailsWorkflowKey,
  positionDetailsWorkflowAtom,
} from "../../../src/features/position-details/state/workflow";
import { walletConnectionStateAtom } from "../../../src/features/wallet/index";
import type { YieldTransactionFlowIntake } from "../../../src/features/yield-transaction-flow/model/intake";
import { yieldFlowRoutes } from "../../../src/features/yield-transaction-flow/model/session";
import {
  YieldOpportunityKey,
  optionalYieldOpportunityAtom,
} from "../../../src/resources/yield-opportunity/optional-yield-opportunity";
import {
  PositionBalancesKey,
  positionBalancesAtom,
  positionBalancesByTypeAtom,
} from "../../../src/resources/yield-positions/yield-positions";
import { appRuntime } from "../../../src/runtime/app-runtime";
import { walletRuntime } from "../../../src/runtime/wallet-runtime";
import {
  makeWidgetNavigation,
  type WidgetNavigationOptions,
} from "../../../src/services/navigation/widget-navigation";
import {
  type WidgetNavigationTarget,
  widgetTargetPath,
  widgetTargetState,
} from "../../../src/services/navigation/widget-routes";
import type { TrackingService } from "../../../src/services/tracking/tracking-service";
import {
  disconnectedLedgerConnectorState,
  type NormalizedWalletState,
} from "../../../src/services/wallet/wallet-state";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiValidatorFixture,
  yieldApiYieldDtoFixture,
  yieldApiYieldFixture,
  yieldBalanceFixture,
} from "../../fixtures";
import {
  makeTestTracking,
  type TestTrackingOptions,
} from "../../utils/services/tracking-service";
import { makeTestNavigation } from "../../utils/services/widget-navigation";
import { makeYieldFlowTestKit } from "../../utils/yield-flow-test-kit";

type Push = (
  to: WidgetNavigationTarget,
  options?: WidgetNavigationOptions
) => void;

/** The intake of the Session the single Start navigation carried to Review. */
const startedIntake = (
  push: Mock<Push>,
  reviewPath: string
): YieldTransactionFlowIntake => {
  expect(push).toHaveBeenCalledOnce();
  const [to] = push.mock.calls[0] ?? [];
  if (to === undefined) throw new Error("Expected a Review navigation");
  expect(widgetTargetPath(to)).toBe(reviewPath);
  return Option.getOrThrow(
    yieldFlowRoutes.Earn.state(widgetTargetState(to)).pipe(
      Option.map((state) => state.yieldFlowSession.intake)
    )
  );
};

const {
  setMaxAmount: setPositionDetailsExitMaxAmountAtom,
  setReceiveToken: setPositionDetailsExitReceiveTokenAtom,
  submit: submitPositionDetailsExitAtom,
} = positionDetailsExitActions;
const {
  modalView: positionPendingActionModalViewAtom,
  openModal: openPositionPendingActionModalAtom,
  run: runPositionPendingActionAtom,
  sheetMount: positionPendingActionSheetMountAtom,
} = positionDetailsPendingActions;

const address = Schema.decodeSync(WalletAddress)(
  "0x1234567890123456789012345678901234567890"
);
const otherAddress = Schema.decodeSync(WalletAddress)(
  "0x2234567890123456789012345678901234567890"
);
const sameAddressDifferentCase = Schema.decodeSync(WalletAddress)(
  address.toUpperCase()
);
const usdsAddress = Schema.decodeSync(TokenAddress)(
  "0xdC035D45d973E3EC169d2276DDab16f1e407384F"
);
const usdcAddress = Schema.decodeSync(TokenAddress)(
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"
);
const scope = new WalletScopeKey({ address, network: "ethereum" });
const skyYieldDto = yieldApiYieldDtoFixture();
const usdsToken = {
  ...skyYieldDto.token,
  address: usdsAddress,
  name: "USDS",
  symbol: "USDS",
};
const usdcToken = {
  ...skyYieldDto.token,
  address: usdcAddress,
  name: "USD Coin",
  symbol: "USDC",
};
const susdsToken = {
  ...skyYieldDto.token,
  address: "0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD",
  name: "Savings USDS",
  symbol: "sUSDS",
};
const skySavingsRateFields = {
  inputTokens: [usdsToken, usdcToken],
  outputToken: susdsToken,
  providerId: "sky",
  token: usdsToken,
  tokens: [usdsToken],
} as const;
const positionYieldId =
  "ethereum-usds-susds-0xa3931d71877c0e7a3148cb7eb4463524fec27fbd-4626-vault";
const ethxAddress = "0xA35b1B31Ce002FBF2058D22F30f95D405200A15b";
const stethAddress = "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84";
const psm3ShareAddress = "0x5555555555555555555555555555555555555555";
const paxosShareAddress = "0x6666666666666666666666666666666666666666";
const ethxToken = {
  ...skyYieldDto.token,
  address: ethxAddress,
  name: "Stader ETHx",
  symbol: "ETHx",
};
const stethToken = {
  ...skyYieldDto.token,
  address: stethAddress,
  name: "Lido Staked ETH",
  symbol: "stETH",
};
const rsethToken = {
  ...skyYieldDto.token,
  address: "0xA1290d69c65A6Fe4DF752f95823fae25cB99e5A7",
  name: "KelpDAO Restaked ETH",
  symbol: "rsETH",
};
/** Native ETH is advertised as `"0x"` and only described by the gas fee token. */
const kelpRsethYield = yieldApiYieldFixture({
  id: positionYieldId,
  inputTokens: [ethxToken, stethToken],
  mechanics: {
    ...skyYieldDto.mechanics,
    arguments: {
      enter: { fields: [] },
      exit: {
        fields: [
          {
            label: "Output Token",
            name: "outputToken",
            options: ["0x", ethxAddress, stethAddress],
            required: true,
            type: "string",
          },
        ],
      },
    },
  },
  outputToken: rsethToken,
  providerId: "kelpdao",
  token: rsethToken,
  tokens: [ethxToken, stethToken],
});
const optionalOutputTokenYield = ({
  options,
  outputToken,
  providerId,
}: {
  readonly options: ReadonlyArray<string>;
  readonly outputToken: typeof skyYieldDto.token;
  readonly providerId: string;
}) =>
  yieldApiYieldFixture({
    id: positionYieldId,
    inputTokens: [usdcToken, usdsToken],
    mechanics: {
      ...skyYieldDto.mechanics,
      arguments: {
        enter: { fields: [] },
        exit: {
          fields: [
            {
              label: "Output Token",
              name: "outputToken",
              options: [...options],
              required: false,
              type: "string",
            },
          ],
        },
      },
    },
    outputToken,
    providerId,
    token: usdcToken,
    tokens: [usdcToken],
  });
const baseYield = yieldApiYieldDtoFixture();
const selectedYield = yieldApiYieldFixture({
  ...skySavingsRateFields,
  id: positionYieldId,
  metadata: {
    ...baseYield.metadata,
    supportedStandards: ["ERC4626"],
  },
});
const balance = Schema.decodeSync(EarnBalance)(
  yieldBalanceFixture({
    address,
    amount: "1",
    token: selectedYield.token,
  })
);
const manageBalance = Schema.decodeSync(EarnBalance)(
  yieldBalanceFixture({
    address,
    amount: "1",
    pendingActions: [
      {
        amount: "1",
        arguments: { fields: [] },
        intent: "manage",
        passthrough: "wallet-a-action",
        type: "CLAIM_REWARDS",
      },
    ],
    token: selectedYield.token,
  })
);
const manageAction = manageBalance.pendingActions[0]!;
const workflowKey = new PositionDetailsWorkflowKey({
  balanceId: "default",
  integrationId: selectedYield.id,
  pendingActionType: null,
  scope,
});
const positionKey = new PositionBalancesKey({
  balanceId: workflowKey.balanceId,
  scope,
  yieldId: selectedYield.id,
});
const exitReviewPath = `/positions/${selectedYield.id}/default/unstake/review`;
const manageReviewPath = `/positions/${selectedYield.id}/default/pending-action/review`;

const makeConnectedWallet = (
  overrides: Partial<
    Extract<NormalizedWalletState, { readonly status: "connected" }>
  > = {}
): Extract<NormalizedWalletState, { readonly status: "connected" }> => ({
  additionalAddresses: null,
  address,
  chain: {} as never,
  connector: {} as never,
  connectorChains: [],
  isLedgerLive: false,
  isLedgerLiveAccountPlaceholder: false,
  ledgerAccounts: [],
  network: "ethereum",
  status: "connected",
  ...overrides,
});

const makeRegistry = ({
  push,
  serviceWallet,
  trackEvent,
  wallet = makeConnectedWallet(),
  yieldBalance = balance,
  yieldOpportunity = selectedYield,
  zama,
}: {
  readonly push: Mock<Push>;
  readonly serviceWallet?: NormalizedWalletState;
  readonly trackEvent: NonNullable<TestTrackingOptions["trackEvent"]>;
  readonly wallet?: NormalizedWalletState;
  readonly yieldBalance?: EarnBalance;
  readonly yieldOpportunity?: typeof selectedYield;
  readonly zama?: Parameters<typeof makeYieldFlowTestKit>[0]["zama"];
}) => {
  const navigation = makeWidgetNavigation({
    back: () => Effect.void,
    push: (path, options) => Effect.sync(() => push(path, options)),
    replace: () => Effect.void,
  });
  const walletState = {
    connection: serviceWallet ?? wallet,
    ledger: disconnectedLedgerConnectorState,
  };
  return AtomRegistry.make({
    initialValues: [
      Atom.initialValue(
        appRuntime.layer,
        Layer.unwrap(
          Effect.all({
            navigation: makeTestNavigation({ execute: navigation.execute }),
            tracking: makeTestTracking({ trackEvent }),
          }).pipe(
            Effect.map(({ navigation: testNavigation, tracking }) =>
              Layer.merge(testNavigation.layer, tracking.layer)
            )
          )
        ) as never
      ),
      Atom.initialValue(
        walletRuntime.layer,
        Layer.unwrap(
          makeYieldFlowTestKit({
            initialWalletState: walletState,
            navigation: { execute: navigation.execute },
            ...(zama ? { zama } : {}),
          }).pipe(Effect.map((kit) => kit.layer))
        ) as never
      ),
      Atom.initialValue(walletConnectionStateAtom, wallet),
      Atom.initialValue(
        optionalYieldOpportunityAtom(
          new YieldOpportunityKey({ yieldId: selectedYield.id })
        ),
        AsyncResult.success(yieldOpportunity)
      ),
      Atom.initialValue(
        positionBalancesAtom(positionKey),
        AsyncResult.success({
          balances: [yieldBalance],
          rewardRate: null,
          type: "default" as const,
        })
      ),
      Atom.initialValue(
        positionBalancesByTypeAtom(positionKey),
        AsyncResult.success(
          new Map([
            [
              "active",
              [{ ...yieldBalance, tokenPriceInUsd: new BigNumber(1) }],
            ],
          ])
        )
      ),
    ],
  });
};

const setExitAmount = (
  registry: AtomRegistry.AtomRegistry,
  amount: BigNumber.Value
) =>
  registry.set(
    positionDetailsWorkflowAtom(workflowKey),
    makePositionDetailsWorkflowState(new BigNumber(amount))
  );

/** A command's outcome once it settles. */
const settledOutcome = async <A, E>(
  registry: AtomRegistry.AtomRegistry,
  atom: Atom.Atom<AsyncResult.AsyncResult<A, E>>
): Promise<A> => {
  await vi.waitFor(() =>
    expect(AsyncResult.isSuccess(registry.get(atom))).toBe(true)
  );
  return AsyncResult.getOrThrow(registry.get(atom));
};

describe("Position Details exit command", () => {
  it("keeps an untouched exit amount neutral, disabled with its reason", async () => {
    const yieldDto = yieldApiYieldDtoFixture();
    const constrainedYield = yieldApiYieldFixture({
      ...skySavingsRateFields,
      id: selectedYield.id,
      mechanics: {
        ...yieldDto.mechanics,
        arguments: {
          ...yieldDto.mechanics.arguments,
          exit: {
            fields: [
              {
                label: "Amount",
                maximum: "10",
                minimum: "1",
                name: "amount",
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      yieldOpportunity: constrainedYield,
    });
    const commandAtom = submitPositionDetailsExitAtom(workflowKey);
    const viewAtom = positionDetailsViewAtom(workflowKey);
    const unmountView = registry.mount(viewAtom);

    try {
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: false,
        unstakeBlocker: "EnterAmount",
        unstakeDisabled: true,
        unstakeIsGreaterOrLessIntegrationLimitError: false,
      });

      setExitAmount(registry, "0.5");
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: true,
        unstakeAmountGreaterThanAvailable: false,
        unstakeBlocker: "BelowMinimum",
        unstakeDisabled: true,
        unstakeIsGreaterOrLessIntegrationLimitError: true,
      });

      setExitAmount(registry, 0);
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: false,
        unstakeBlocker: "EnterAmount",
        unstakeDisabled: true,
        unstakeIsGreaterOrLessIntegrationLimitError: false,
      });

      registry.set(commandAtom, undefined);

      await vi.waitFor(() =>
        expect(AsyncResult.isSuccess(registry.get(commandAtom))).toBe(true)
      );
      expect(AsyncResult.getOrThrow(registry.get(commandAtom))).toEqual({
        _tag: "Invalid",
      });
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: true,
        unstakeDisabled: true,
        unstakeIsGreaterOrLessIntegrationLimitError: true,
      });
    } finally {
      unmountView();
      registry.dispose();
    }
  });

  it("flags an amount above the position balance and blocks its submission", () => {
    const yieldDto = yieldApiYieldDtoFixture();
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      // The amount must be editable, or the view pins it to the balance.
      yieldOpportunity: yieldApiYieldFixture({
        ...skySavingsRateFields,
        id: selectedYield.id,
        mechanics: {
          ...yieldDto.mechanics,
          arguments: {
            ...yieldDto.mechanics.arguments,
            exit: {
              fields: [
                {
                  label: "Amount",
                  name: "amount",
                  required: true,
                  type: "string",
                },
              ],
            },
          },
        },
      }),
    });
    const viewAtom = positionDetailsViewAtom(workflowKey);
    const unmountView = registry.mount(viewAtom);
    try {
      setExitAmount(registry, "2");
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: true,
        unstakeAmountGreaterThanAvailable: true,
        unstakeBlocker: "InsufficientBalance",
        unstakeDisabled: true,
      });

      setExitAmount(registry, "0.5");
      expect(registry.get(viewAtom)).toMatchObject({
        unstakeAmountError: false,
        unstakeAmountGreaterThanAvailable: false,
        unstakeDisabled: false,
      });
    } finally {
      unmountView();
      registry.dispose();
    }
  });

  it.each([
    {
      expectedAddress: usdsAddress,
      expectedSymbol: "USDS",
      name: "default USDS",
      selectedAddress: null,
    },
    {
      expectedAddress: usdcAddress,
      expectedSymbol: "USDC",
      name: "selected USDC",
      selectedAddress: usdcAddress,
    },
  ] as const)(
    "hands the $name Exit Receive Token to Yield Flow",
    async ({ expectedAddress, expectedSymbol, selectedAddress }) => {
      const push = vi.fn<Push>();
      const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
        () => Effect.void
      );
      const yieldDto = yieldApiYieldDtoFixture();
      const eligibleYield = yieldApiYieldFixture({
        ...skySavingsRateFields,
        id: selectedYield.id,
        metadata: { ...yieldDto.metadata, ...selectedYield.metadata },
        mechanics: {
          ...yieldDto.mechanics,
          arguments: {
            ...yieldDto.mechanics.arguments,
            exit: {
              fields: [
                {
                  label: "Output Token",
                  name: "outputToken",
                  // USDS is listed second: Sky Savings Rate prefers it.
                  options: [
                    "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
                    "0xdC035D45d973E3EC169d2276DDab16f1e407384F",
                  ],
                  required: false,
                  type: "string",
                },
              ],
            },
          },
        },
      });
      const registry = makeRegistry({
        push,
        trackEvent,
        yieldOpportunity: eligibleYield,
      });
      const commandAtom = submitPositionDetailsExitAtom(workflowKey);
      const viewAtom = positionDetailsViewAtom(workflowKey);
      const unmountView = registry.mount(viewAtom);

      try {
        setExitAmount(registry, "0.4");
        if (selectedAddress) {
          registry.set(
            setPositionDetailsExitReceiveTokenAtom(workflowKey),
            selectedAddress
          );
        }
        expect(registry.get(viewAtom)).toMatchObject({
          exitReceiveTokenSelection: {
            selected: { address: expectedAddress, symbol: expectedSymbol },
          },
          integrationData: { id: selectedYield.id },
        });
        registry.set(commandAtom, undefined);

        await vi.waitFor(() =>
          expect(AsyncResult.isSuccess(registry.get(commandAtom))).toBe(true)
        );
        expect(AsyncResult.getOrThrow(registry.get(commandAtom))).toEqual({
          _tag: "Started",
        });
        expect(startedIntake(push, exitReviewPath)).toMatchObject({
          _tag: "Exit",
          receiveToken: { address: expectedAddress, symbol: expectedSymbol },
          request: { arguments: { outputToken: expectedAddress } },
        });
      } finally {
        unmountView();
        registry.dispose();
      }
    }
  );

  it.each([
    {
      expectedAddress: "0x",
      expectedSymbol: "ETH",
      name: "default native ETH",
      selectedAddress: null,
    },
    {
      expectedAddress: ethxAddress,
      expectedSymbol: "ETHx",
      name: "selected ETHx",
      selectedAddress: ethxAddress,
    },
    {
      expectedAddress: stethAddress,
      expectedSymbol: "stETH",
      name: "selected stETH",
      selectedAddress: stethAddress,
    },
  ] as const)(
    "sends the $name receive token for a KelpDAO rsETH Exit",
    async ({ expectedAddress, expectedSymbol, selectedAddress }) => {
      const push = vi.fn<Push>();
      const registry = makeRegistry({
        push,
        trackEvent: () => Effect.void,
        yieldOpportunity: kelpRsethYield,
      });
      const viewAtom = positionDetailsViewAtom(workflowKey);
      const unmountView = registry.mount(viewAtom);

      try {
        setExitAmount(registry, "0.4");
        if (selectedAddress) {
          registry.set(
            setPositionDetailsExitReceiveTokenAtom(workflowKey),
            Schema.decodeSync(TokenAddress)(selectedAddress)
          );
        }
        expect(registry.get(viewAtom)).toMatchObject({
          exitReceiveTokenSelection: {
            options: [
              { address: "0x", symbol: "ETH" },
              { address: ethxAddress, symbol: "ETHx" },
              { address: stethAddress, symbol: "stETH" },
            ],
            selected: { address: expectedAddress, symbol: expectedSymbol },
          },
        });
        registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

        await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
        expect(startedIntake(push, exitReviewPath)).toMatchObject({
          _tag: "Exit",
          receiveToken: { address: expectedAddress, symbol: expectedSymbol },
          request: { arguments: { outputToken: expectedAddress } },
        });
      } finally {
        unmountView();
        registry.dispose();
      }
    }
  );

  it.each([
    {
      expectedAddress: usdcAddress,
      expectedSymbol: "USDC",
      name: "Sky PSM3",
      yieldOpportunity: optionalOutputTokenYield({
        options: [usdcAddress, usdsAddress],
        outputToken: {
          ...usdcToken,
          address: psm3ShareAddress,
          symbol: "sUSDC",
        },
        providerId: "sky",
      }),
    },
    {
      expectedAddress: usdcAddress,
      expectedSymbol: "USDC",
      name: "Paxos",
      yieldOpportunity: optionalOutputTokenYield({
        options: [usdcAddress, usdsAddress],
        outputToken: {
          ...usdcToken,
          address: paxosShareAddress,
          symbol: "USDG",
        },
        providerId: "paxos",
      }),
    },
  ] as const)(
    "defaults the optional $name receive token to the first advertised option",
    async ({ expectedAddress, expectedSymbol, yieldOpportunity }) => {
      const push = vi.fn<Push>();
      const registry = makeRegistry({
        push,
        trackEvent: () => Effect.void,
        yieldOpportunity,
      });

      try {
        setExitAmount(registry, "0.4");
        registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

        await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
        expect(startedIntake(push, exitReviewPath)).toMatchObject({
          _tag: "Exit",
          receiveToken: { address: expectedAddress, symbol: expectedSymbol },
          request: { arguments: { outputToken: expectedAddress } },
        });
      } finally {
        registry.dispose();
      }
    }
  );

  it("blocks an Exit whose required receive token is unresolved", () => {
    expect(
      resolvePositionDetailsExitSubmission({
        amountValid: true,
        canMount: true,
        facts: {
          additionalAddresses: null,
          address,
          amount: new BigNumber("0.4"),
          integration: kelpRsethYield,
          receiveToken: null,
          stakedOrLiquidBalances: [],
          token: kelpRsethYield.token,
          useMaxAmount: false,
        },
        kycBlocking: false,
        token: kelpRsethYield.token,
      })
    ).toEqual({ _tag: "Invalid" });
  });

  it("preserves the closed Yield rejection for Exit", async () => {
    const push = vi.fn<Push>();
    const registry = makeRegistry({
      push,
      serviceWallet: makeConnectedWallet({ address: otherAddress }),
      trackEvent: () => Effect.void,
    });
    const commandAtom = submitPositionDetailsExitAtom(workflowKey);

    try {
      setExitAmount(registry, "0.4");
      registry.set(commandAtom, undefined);

      await vi.waitFor(() =>
        expect(AsyncResult.isSuccess(registry.get(commandAtom))).toBe(true)
      );
      expect(AsyncResult.getOrThrow(registry.get(commandAtom))).toEqual({
        _tag: "Rejected",
        reason: "RejectedOwner",
      });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("preserves the closed Yield rejection for a Pending Action", async () => {
    const push = vi.fn<Push>();
    const registry = makeRegistry({
      push,
      serviceWallet: makeConnectedWallet({ address: otherAddress }),
      trackEvent: () => Effect.void,
      yieldBalance: manageBalance,
    });
    const commandAtom = runPositionPendingActionAtom(workflowKey);

    try {
      registry.set(commandAtom, {
        _tag: "Select",
        pendingAction: manageAction,
        yieldBalance: manageBalance,
      });

      await vi.waitFor(() =>
        expect(AsyncResult.isSuccess(registry.get(commandAtom))).toBe(true)
      );
      expect(AsyncResult.getOrThrow(registry.get(commandAtom))).toEqual({
        _tag: "Rejected",
        attemptId: null,
        reason: "RejectedOwner",
      });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("rejects a Pending Action that disappeared from current balances", async () => {
    const push = vi.fn<Push>();
    const registry = makeRegistry({
      push,
      trackEvent: () => Effect.void,
    });

    try {
      registry.set(runPositionPendingActionAtom(workflowKey), {
        _tag: "Select",
        pendingAction: manageAction,
        yieldBalance: manageBalance,
      });

      expect(
        await settledOutcome(
          registry,
          runPositionPendingActionAtom(workflowKey)
        )
      ).toMatchObject({ _tag: "Unavailable" });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("rejects a Pending Action amount invalidated by current constraints", async () => {
    const push = vi.fn<Push>();
    const constrainedBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "10",
        pendingActions: [
          {
            amount: "10",
            arguments: {
              fields: [
                {
                  label: "Amount",
                  maximum: "10",
                  minimum: "5",
                  name: "amount",
                  required: true,
                  type: "string",
                },
              ],
            },
            intent: "manage",
            passthrough: "constrained-action",
            type: "CLAIM_REWARDS",
          },
        ],
        token: selectedYield.token,
      })
    );
    const constrainedAction = constrainedBalance.pendingActions[0]!;
    const constrainedKey = getPendingActionStateKey({
      actionType: constrainedAction.type,
      balanceType: constrainedBalance.type,
      passthrough: constrainedAction.passthrough,
      token: constrainedBalance.token,
    });
    const registry = makeRegistry({
      push,
      trackEvent: () => Effect.void,
      yieldBalance: constrainedBalance,
    });

    try {
      registry.set(positionDetailsWorkflowAtom(workflowKey), {
        exitReceiveTokenAddress: null,
        pendingActions: new Map([[constrainedKey, new BigNumber(4)]]),
        unstakeAmount: new BigNumber(0),
        unstakeUseMaxAmount: false,
      });
      registry.set(runPositionPendingActionAtom(workflowKey), {
        _tag: "Select",
        pendingAction: constrainedAction,
        yieldBalance: constrainedBalance,
      });

      expect(
        await settledOutcome(
          registry,
          runPositionPendingActionAtom(workflowKey)
        )
      ).toMatchObject({ _tag: "Unavailable" });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it.effect("does not order Pending Action start behind telemetry", () =>
    Effect.gen(function* () {
      const push = vi.fn<Push>();
      const trackingRelease = yield* Deferred.make<void>();
      const registry = makeRegistry({
        push,
        trackEvent: () => Deferred.await(trackingRelease),
        yieldBalance: manageBalance,
      });
      const commandAtom = runPositionPendingActionAtom(workflowKey);

      try {
        registry.set(commandAtom, {
          _tag: "Select",
          pendingAction: manageAction,
          yieldBalance: manageBalance,
        });

        yield* Effect.promise(() =>
          vi.waitFor(() => expect(push).toHaveBeenCalledOnce())
        );
        yield* Effect.promise(() =>
          vi.waitFor(() =>
            expect(AsyncResult.isSuccess(registry.get(commandAtom))).toBe(true)
          )
        );
        expect(AsyncResult.getOrThrow(registry.get(commandAtom))).toMatchObject(
          {
            _tag: "Started",
          }
        );
        yield* Deferred.succeed(trackingRelease, undefined);
      } finally {
        registry.dispose();
      }
    })
  );

  it.each([
    { name: "validatorAddress", type: "string" },
    { name: "validatorAddresses", type: "string" },
    { name: "subnetId", type: "number" },
  ] as const)(
    "does not start Exit without required $name mechanics",
    async ({ name, type }) => {
      const push = vi.fn<Push>();
      const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
        () => Effect.void
      );
      const yieldDto = yieldApiYieldDtoFixture();
      const requiredYield = yieldApiYieldFixture({
        mechanics: {
          ...yieldDto.mechanics,
          arguments: {
            ...yieldDto.mechanics.arguments,
            exit: {
              fields: [{ label: name, name, required: true, type }],
            },
          },
        },
      });
      const registry = makeRegistry({
        push,
        trackEvent,
        yieldOpportunity: requiredYield,
      });

      try {
        setExitAmount(registry, "0.4");
        registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

        expect(
          await settledOutcome(
            registry,
            submitPositionDetailsExitAtom(workflowKey)
          )
        ).toEqual({ _tag: "Invalid" });
        expect(push).not.toHaveBeenCalled();
      } finally {
        registry.dispose();
      }
    }
  );

  it("starts Exit from a valid displayed partial amount", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({ push, trackEvent });

    try {
      setExitAmount(registry, "0.4");
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      const intake = startedIntake(push, exitReviewPath);
      expect(intake).toMatchObject({ _tag: "Exit", receiveToken: null });
      if (intake._tag !== "Exit") {
        throw new Error("Expected an active Exit intake");
      }
      expect(intake.request.arguments).not.toHaveProperty("outputToken");
    } finally {
      registry.dispose();
    }
  });

  it("forwards the receive token without enforcing an option count", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const yieldDto = yieldApiYieldDtoFixture();
    const incompleteCapabilityYield = yieldApiYieldFixture({
      ...skySavingsRateFields,
      id: selectedYield.id,
      mechanics: {
        ...yieldDto.mechanics,
        arguments: {
          ...yieldDto.mechanics.arguments,
          exit: {
            fields: [
              {
                label: "Output Token",
                name: "outputToken",
                options: ["0xdC035D45d973E3EC169d2276DDab16f1e407384F"],
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const registry = makeRegistry({
      push,
      trackEvent,
      yieldOpportunity: incompleteCapabilityYield,
    });

    try {
      setExitAmount(registry, "0.4");
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      const intake = startedIntake(push, exitReviewPath);
      expect(intake).toMatchObject({
        _tag: "Exit",
        receiveToken: { address: usdsAddress, symbol: "USDS" },
      });
      if (intake._tag !== "Exit") {
        throw new Error("Expected an active Exit intake");
      }
      expect(intake.request.arguments).toHaveProperty(
        "outputToken",
        usdsAddress
      );
    } finally {
      registry.dispose();
    }
  });

  it("marks an untouched forced full-balance Exit as useMaxAmount", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const yieldDto = yieldApiYieldDtoFixture();
    const forceMaxYield = yieldApiYieldFixture({
      mechanics: {
        ...yieldDto.mechanics,
        arguments: {
          ...yieldDto.mechanics.arguments,
          exit: {
            fields: [
              {
                label: "Amount",
                maximum: "-1",
                minimum: "-1",
                name: "amount",
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const registry = makeRegistry({
      push,
      trackEvent,
      yieldOpportunity: forceMaxYield,
    });

    try {
      setExitAmount(registry, 0);
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      expect(startedIntake(push, exitReviewPath)).toMatchObject({
        _tag: "Exit",
        request: {
          arguments: {
            amount: "1",
            useMaxAmount: true,
          },
        },
        unstakeAmount: new BigNumber(1),
      });
    } finally {
      registry.dispose();
    }
  });

  it("includes every required option-backed Exit scalar", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const yieldDto = yieldApiYieldDtoFixture();
    const requiredYield = yieldApiYieldFixture({
      mechanics: {
        ...yieldDto.mechanics,
        arguments: {
          ...yieldDto.mechanics.arguments,
          exit: {
            fields: [
              {
                label: "Provider",
                name: "providerId",
                options: ["provider-a"],
                required: true,
                type: "string",
              },
              {
                label: "Resource",
                name: "tronResource",
                options: ["ENERGY"],
                required: true,
                type: "enum",
              },
              {
                label: "Validators",
                name: "validatorAddresses",
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const validatorBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "1",
        token: requiredYield.token,
        validators: [
          yieldApiValidatorFixture({
            address: "validator-a",
          }),
        ],
      })
    );
    const registry = makeRegistry({
      push,
      trackEvent,
      yieldBalance: validatorBalance,
      yieldOpportunity: requiredYield,
    });

    try {
      setExitAmount(registry, "0.4");
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      expect(startedIntake(push, exitReviewPath)).toMatchObject({
        _tag: "Exit",
        request: {
          arguments: {
            providerId: "provider-a",
            tronResource: "ENERGY",
            validatorAddresses: ["validator-a"],
          },
        },
      });
    } finally {
      registry.dispose();
    }
  });

  it.each(["validatorAddress", "validatorAddresses"] as const)(
    "does not start Manage without required %s arguments",
    async (name) => {
      const push = vi.fn<Push>();
      const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
        () => Effect.void
      );
      const requiredManageBalance = Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          address,
          amount: "1",
          pendingActions: [
            {
              amount: "1",
              arguments: {
                fields: [
                  {
                    label: name,
                    name,
                    required: true,
                    type: "string",
                  },
                ],
              },
              intent: "manage",
              passthrough: "wallet-a-action",
              type: "CLAIM_REWARDS",
            },
          ],
          token: selectedYield.token,
        })
      );
      const requiredAction = requiredManageBalance.pendingActions[0]!;
      const registry = makeRegistry({
        push,
        trackEvent,
        yieldBalance: requiredManageBalance,
      });

      try {
        registry.set(openPositionPendingActionModalAtom(workflowKey), {
          pendingAction: requiredAction,
          yieldBalance: requiredManageBalance,
        });
        registry.set(runPositionPendingActionAtom(workflowKey), {
          _tag: "SubmitValidators",
        });
        await vi.waitFor(() =>
          expect(trackEvent).toHaveBeenCalledWith(
            "validatorsSubmitted",
            expect.anything()
          )
        );

        expect(
          await settledOutcome(
            registry,
            runPositionPendingActionAtom(workflowKey)
          )
        ).toMatchObject({ _tag: "Unavailable" });
        expect(push).not.toHaveBeenCalled();
      } finally {
        registry.dispose();
      }
    }
  );

  it("keeps the validator sheet open through a started flow, closing it when the sheet goes", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const validatorBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "1",
        pendingActions: [
          {
            amount: "1",
            arguments: {
              fields: [
                {
                  label: "Validators",
                  name: "validatorAddresses",
                  required: true,
                  type: "string",
                },
              ],
            },
            intent: "manage",
            passthrough: "wallet-a-action",
            type: "CLAIM_REWARDS",
          },
        ],
        token: selectedYield.token,
        validators: [yieldApiValidatorFixture({ address: "validator-a" })],
      })
    );
    const pendingAction = validatorBalance.pendingActions[0]!;
    const registry = makeRegistry({
      push,
      trackEvent,
      yieldBalance: validatorBalance,
    });
    const modalAtom = positionPendingActionModalViewAtom(workflowKey);
    const unmount = registry.mount(modalAtom);
    const unmountSheet = registry.mount(
      positionPendingActionSheetMountAtom(workflowKey)
    );

    try {
      registry.set(openPositionPendingActionModalAtom(workflowKey), {
        pendingAction,
        yieldBalance: validatorBalance,
      });
      expect(registry.get(modalAtom)._tag).toBe("Open");

      registry.set(runPositionPendingActionAtom(workflowKey), {
        _tag: "SubmitValidators",
      });
      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      // The flow's Review replaces the page; the sheet stays until it does.
      expect(registry.get(modalAtom)._tag).toBe("Open");

      unmountSheet();
      await vi.waitFor(() =>
        expect(registry.get(modalAtom)._tag).toBe("Closed")
      );

      registry.set(openPositionPendingActionModalAtom(workflowKey), {
        pendingAction,
        yieldBalance: validatorBalance,
      });
      expect(registry.get(modalAtom)._tag).toBe("Open");
    } finally {
      unmount();
      registry.dispose();
    }
  });

  it("sets the displayed maximum and tracks the user intent", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({ push, trackEvent });

    try {
      registry.set(setPositionDetailsExitMaxAmountAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(trackEvent).toHaveBeenCalledOnce());
      expect(registry.get(positionDetailsWorkflowAtom(workflowKey))).toEqual({
        exitReceiveTokenAddress: null,
        pendingActions: new Map(),
        unstakeAmount: new BigNumber(1),
        unstakeUseMaxAmount: true,
      });
      expect(trackEvent).toHaveBeenCalledWith("positionDetailsPageMaxClicked", {
        yieldId: selectedYield.id,
      });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("keeps semantic Exit Max bound to the latest live maximum", async () => {
    const refreshedBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        address,
        amount: "0.75",
        token: selectedYield.token,
      })
    );
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      yieldBalance: refreshedBalance,
    });
    const viewAtom = positionDetailsViewAtom(workflowKey);
    const unmount = registry.mount(viewAtom);

    try {
      registry.set(positionDetailsWorkflowAtom(workflowKey), {
        exitReceiveTokenAddress: null,
        pendingActions: new Map(),
        unstakeAmount: new BigNumber(1),
        unstakeUseMaxAmount: true,
      });

      expect(registry.get(viewAtom).unstakeAmount.toString()).toBe("0.75");
      expect(
        registry.get(positionDetailsWorkflowAtom(workflowKey))
          .unstakeUseMaxAmount
      ).toBe(true);
    } finally {
      unmount();
      registry.dispose();
    }
  });

  it("values a partial Exit in USD from the entered amount", () => {
    const yieldDto = yieldApiYieldDtoFixture();
    const partialExitYield = yieldApiYieldFixture({
      ...skySavingsRateFields,
      id: selectedYield.id,
      metadata: { ...yieldDto.metadata, ...selectedYield.metadata },
      mechanics: {
        ...yieldDto.mechanics,
        arguments: {
          ...yieldDto.mechanics.arguments,
          exit: {
            fields: [
              {
                label: "Amount",
                maximum: "2",
                minimum: "0",
                name: "amount",
                required: true,
                type: "string",
              },
            ],
          },
        },
      },
    });
    const partialBalance = Schema.decodeSync(EarnBalance)(
      yieldBalanceFixture({
        amount: "2",
        amountUsd: "10",
        token: partialExitYield.token,
      })
    );
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      yieldBalance: partialBalance,
      yieldOpportunity: partialExitYield,
    });
    const viewAtom = positionDetailsViewAtom(workflowKey);
    const unmountView = registry.mount(viewAtom);

    try {
      setExitAmount(registry, "0.5");

      const view = registry.get(viewAtom);
      expect(view.unstakeAmount).toEqual(new BigNumber("0.5"));
      expect(view.unstakeAmountUsd?.toString(10)).toBe("2.5");
    } finally {
      unmountView();
      registry.dispose();
    }
  });

  it("rejects a stale Exit command after the Wallet Scope Owner changes", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({
      push,
      trackEvent,
      wallet: makeConnectedWallet({ address: otherAddress }),
    });

    try {
      setExitAmount(registry, "0.4");
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      expect(
        await settledOutcome(
          registry,
          submitPositionDetailsExitAtom(workflowKey)
        )
      ).toEqual({ _tag: "Rejected", reason: "RejectedOwner" });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("rejects a stale Manage command after the Wallet Scope Owner changes", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({
      push,
      trackEvent,
      wallet: makeConnectedWallet({ address: otherAddress }),
      // The action is still held, so only the owner change can reject it.
      yieldBalance: manageBalance,
    });

    try {
      registry.set(runPositionPendingActionAtom(workflowKey), {
        _tag: "Select",
        pendingAction: manageAction,
        yieldBalance: manageBalance,
      });

      expect(
        await settledOutcome(
          registry,
          runPositionPendingActionAtom(workflowKey)
        )
      ).toMatchObject({ _tag: "Rejected", reason: "RejectedOwner" });
      expect(push).not.toHaveBeenCalled();
    } finally {
      registry.dispose();
    }
  });

  it("starts Exit for a refreshed Wallet Scope with the same owner", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({
      push,
      trackEvent,
      wallet: makeConnectedWallet({
        additionalAddresses: { cosmosPubKey: "cosmos-refreshed" },
        address: sameAddressDifferentCase,
      }),
    });

    try {
      setExitAmount(registry, "0.4");
      registry.set(submitPositionDetailsExitAtom(workflowKey), undefined);

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      expect(startedIntake(push, exitReviewPath)).toMatchObject({
        _tag: "Exit",
      });
    } finally {
      registry.dispose();
    }
  });

  it("starts Manage for a refreshed Wallet Scope with the same owner", async () => {
    const push = vi.fn<Push>();
    const trackEvent = vi.fn<TrackingService["Service"]["trackEvent"]>(
      () => Effect.void
    );
    const registry = makeRegistry({
      push,
      trackEvent,
      wallet: makeConnectedWallet({
        additionalAddresses: { cosmosPubKey: "cosmos-refreshed" },
        address: sameAddressDifferentCase,
      }),
      yieldBalance: manageBalance,
    });

    try {
      registry.set(runPositionPendingActionAtom(workflowKey), {
        _tag: "Select",
        pendingAction: manageAction,
        yieldBalance: manageBalance,
      });

      await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
      expect(startedIntake(push, manageReviewPath)).toMatchObject({
        _tag: "Manage",
      });
    } finally {
      registry.dispose();
    }
  });
});

describe("Position Details pending action wallet ownership", () => {
  const validatorBalance = Schema.decodeSync(EarnBalance)(
    yieldBalanceFixture({
      address,
      pendingActions: [
        {
          arguments: {
            fields: [
              {
                label: "Validator",
                name: "validatorAddress",
                required: true,
                type: "address",
              },
            ],
          },
          intent: "manage",
          passthrough: "wallet-a-action",
          type: "CLAIM_REWARDS",
        },
      ],
      token: selectedYield.token,
    })
  );
  /** Opens the modal for the position's owner, then reads it for `walletScope`. */
  const openedFor = (walletScope: WalletScopeKey) => {
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      yieldBalance: validatorBalance,
    });
    const openedAtom = positionPendingActionModalViewAtom(workflowKey);
    const viewAtom = positionPendingActionModalViewAtom(
      new PositionDetailsWorkflowKey({
        balanceId: workflowKey.balanceId,
        integrationId: workflowKey.integrationId,
        pendingActionType: null,
        scope: walletScope,
      })
    );
    const unmountOpened = registry.mount(openedAtom);
    const unmountView = registry.mount(viewAtom);

    try {
      registry.set(openPositionPendingActionModalAtom(workflowKey), {
        pendingAction: validatorBalance.pendingActions[0]!,
        yieldBalance: validatorBalance,
      });
      expect(registry.get(openedAtom)).toMatchObject({
        _tag: "Open",
        pendingAction: { pendingAction: { passthrough: "wallet-a-action" } },
      });
      return registry.get(viewAtom);
    } finally {
      unmountView();
      unmountOpened();
      registry.dispose();
    }
  };

  it("closes a validator-required pending action when its wallet owner changes", () => {
    expect(
      openedFor(
        new WalletScopeKey({ address: otherAddress, network: "ethereum" })
      )._tag
    ).toBe("Closed");
  });

  it("keeps validator selection open when only additional addresses refresh", () => {
    expect(
      openedFor(
        new WalletScopeKey({
          additionalAddresses: { binanceBeaconAddress: "bnb-refreshed" },
          address,
          network: "ethereum",
        })
      )
    ).toMatchObject({
      _tag: "Open",
      pendingAction: { pendingAction: { passthrough: "wallet-a-action" } },
    });
  });
});

describe("Position Details balance reveal", () => {
  it("ends a reveal still running when the user hides balances", async () => {
    const vault = confidentialYieldFixture({ id: selectedYield.id });
    const revealStarted = Promise.withResolvers<void>();
    const revealInterrupted = Promise.withResolvers<void>();
    const registry = makeRegistry({
      push: vi.fn(),
      trackEvent: () => Effect.void,
      yieldBalance: Schema.decodeSync(EarnBalance)(
        yieldBalanceFixture({
          address,
          amount: "0",
          isEncrypted: true,
          shareAmountRaw: `0x${"ab".repeat(32)}`,
          shareToken: confidentialFixture.cShare,
          token: confidentialFixture.cUsdc,
        })
      ),
      yieldOpportunity: vault,
      zama: {
        // Never settles on its own: only an interruption ends it, before it
        // could add back the handles Hide forgot.
        revealHandles: () =>
          Effect.sync(() => revealStarted.resolve()).pipe(
            Effect.andThen(Effect.never),
            Effect.onInterrupt(() =>
              Effect.sync(() => revealInterrupted.resolve())
            )
          ),
      },
    });
    const revealAtom = revealPositionDetailsBalancesAtom(workflowKey);
    const unmount = registry.mount(revealAtom);

    try {
      registry.set(revealAtom, undefined);
      await revealStarted.promise;

      registry.set(hidePositionDetailsBalancesAtom(workflowKey), undefined);

      await revealInterrupted.promise;
      expect(
        registry.get(revealPositionDetailsBalancesStatusAtom(workflowKey))
      ).toEqual({ failed: false, revealing: false });
    } finally {
      unmount();
      registry.dispose();
    }
  });
});
