import { Array as EArray } from "effect";
import { HttpResponse, http } from "msw";
import { UserRejectedRequestError } from "viem";
import { vitest } from "vitest";

import type { ManageActionCommand } from "../../../src/domain/earn/action-models.ts";
import { TransactionHash } from "../../../src/domain/identity/identifiers.ts";
import {
  yieldApiActionFixture,
  yieldApiTransactionFixture,
  yieldApiValidatorFixture,
  yieldApiValidatorsFixture,
  yieldApiYieldDtoFixture,
} from "../../fixtures/index.ts";
import type { TokenDto as LegacyTokenDto } from "../../generated/legacy-api-types.ts";
import { legacyApiRoute, yieldApiRoute } from "../../mocks/api-routes.ts";
import { mockDelay } from "../../mocks/delay.ts";
import { mockWalletListFactory } from "../support/mock-connector.ts";
import type { TestWorker } from "../support/test-extend.ts";
import { waitForMs } from "../support/wait.ts";
import { setUrl as _setUrl } from "./utils.ts";

export const setup = async (
  worker: TestWorker,
  opts?: {
    withValidatorAddressesRequired?: boolean;
  }
) => {
  const account = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

  const ether: LegacyTokenDto = {
    network: "ethereum",
    name: "Ethereum",
    symbol: "ETH",
    decimals: 18,
    coinGeckoId: "ethereum",
    logoURI: "https://assets.stakek.it/tokens/eth.svg",
  };

  const token: LegacyTokenDto = {
    name: "Avalanche C Chain",
    symbol: "AVAX",
    decimals: 18,
    network: "avalanche-c",
    coinGeckoId: "avalanche-2",
    logoURI: "https://assets.stakek.it/tokens/avax.svg",
  };

  const amount = "6.367499123588739454";
  const avaxNativeStakingRewardRate = 0.0508;
  const avaxLiquidStakingRewardRate = 0.0475;

  const yieldApiYieldBase = yieldApiYieldDtoFixture();

  const avaxLiquidStakingValidators = opts?.withValidatorAddressesRequired
    ? [
        yieldApiValidatorFixture({
          address: "0xe92b7ba8497486e94bb59c51f595b590c4a5f894",
          status: "active",
          name: "Stakely",
          logoURI: "https://assets.stakek.it/validators/stakely.png",
          website: "https://stakely.io/",
          rewardRate: {
            total: 0.0393,
            rateType: "APR",
            components: [],
          },
          commission: 0.1,
          tvl: "2263157",
          votingPower: 0.0090962642447408,
          preferred: true,
        }),
      ]
    : [];

  const outputToken = {
    name: "Staked AVAX",
    symbol: "sAVAX",
    decimals: 18,
    network: token.network,
    logoURI: "https://assets.stakek.it/tokens/savax.svg",
    address: "0x2b2c81e08f1af8835a78bb2a90ae924ace0ea4be",
  };
  const avaxNativeStaking = yieldApiYieldDtoFixture({
    id: "avalanche-avax-native-staking",
    network: token.network,
    token,
    tokens: [token],
    inputTokens: [token],
    outputToken: token,
    rewardRate: {
      ...yieldApiYieldBase.rewardRate,
      total: avaxNativeStakingRewardRate,
    },
    mechanics: {
      ...yieldApiYieldBase.mechanics,
      type: "staking",
      gasFeeToken: token,
    },
  });
  const avaxLiquidStaking = yieldApiYieldDtoFixture({
    id: "avalanche-avax-liquid-staking",
    network: token.network,
    providerId: "benqi",
    token,
    tokens: [token],
    inputTokens: [token],
    outputToken,
    rewardRate: {
      ...yieldApiYieldBase.rewardRate,
      total: avaxLiquidStakingRewardRate,
    },
    metadata: {
      ...yieldApiYieldBase.metadata,
      name: "AVAX Liquid Staking",
    },
    mechanics: {
      ...yieldApiYieldBase.mechanics,
      type: "staking",
      requiresValidatorSelection: avaxLiquidStakingValidators.length > 0,
      gasFeeToken: token,
    },
  });

  const pendingActionAmount = "0.019258000000000000";
  const pendingActions = [
    {
      intent: "manage" as const,
      type: "CLAIM_REWARDS" as const,
      passthrough:
        "eyJhZGRyZXNzZXMiOnsiYWRkcmVzcyI6IlRTWjFBazlaVjNOam1Wd3NUejNxMnNuYzdYR1FFSlZTRUQifX0=",
      amount: pendingActionAmount,
      arguments: {
        fields: opts?.withValidatorAddressesRequired
          ? [
              {
                name: "validatorAddresses" as const,
                type: "address" as const,
                label: "Validators",
                required: true,
                isArray: true,
              },
            ]
          : [],
      },
    },
  ];
  const avaxLiquidStakingBalances = [
    {
      address: account,
      type: "claimable",
      amount: pendingActionAmount,
      amountRaw: "19258000000000000",
      pendingActions,
      // A reward token can share the provider's name, as COMP does on Compound.
      token: {
        name: "Benqi",
        symbol: "QI",
        network: token.network,
        decimals: 18,
        address: "0x8729438EB15e2C8B576fCc6AeCdA6A148776C0F5",
      },
      amountUsd: "0.84",
      isEarning: false,
    },
  ];

  const pendingTransaction = yieldApiTransactionFixture({
    id: "be6f79f6-938e-48e5-bc38-8f7485d6ea67",
    network: token.network,
    type: "CLAIM_REWARDS",
    status: "CREATED",
    isMessage: false,
  });
  const pendingAction = yieldApiActionFixture({
    id: "pending-claim-rewards-action",
    intent: "manage",
    type: "CLAIM_REWARDS",
    yieldId: avaxLiquidStaking.id,
    address: account,
    transactions: [pendingTransaction],
  });

  worker.use(
    http.get(legacyApiRoute("/v1/tokens"), async () => {
      await mockDelay();

      return HttpResponse.json([
        {
          token: {
            name: "Avalanche C Chain",
            symbol: "AVAX",
            decimals: 18,
            network: "avalanche-c",
            coinGeckoId: "avalanche-2",
            logoURI: "https://assets.stakek.it/tokens/avax.svg",
          },
          availableYields: [avaxNativeStaking.id, avaxLiquidStaking.id],
        },
        { token: ether, availableYields: ["ethereum-eth-etherfi-staking"] },
      ]);
    }),
    http.get(yieldApiRoute("/v1/networks"), async () => {
      await mockDelay();
      return HttpResponse.json([{ id: token.network }, { id: ether.network }]);
    }),

    http.get(
      legacyApiRoute("/v2/networks/:network/addresses/:address/tokens"),
      async () => {
        await mockDelay();
        return HttpResponse.json([
          {
            token,
            amount,
            availableYields: [avaxNativeStaking.id, avaxLiquidStaking.id],
          },
        ]);
      }
    ),

    http.post(legacyApiRoute("/v1/tokens/balances"), async () => {
      await mockDelay();
      return HttpResponse.json([
        {
          token,
          amount,
          availableYields: [avaxNativeStaking.id, avaxLiquidStaking.id],
        },
      ]);
    }),

    http.post(legacyApiRoute("/v1/tokens/prices"), async () => {
      await mockDelay();
      return HttpResponse.json({
        "avalanche-c-undefined": {
          price: 43.92,
          price_24_h: -5.378057848410026,
        },
      });
    }),
    http.get(yieldApiRoute("/v1/yields"), async () => {
      await mockDelay();

      const items = [avaxNativeStaking, avaxLiquidStaking];

      return HttpResponse.json({
        items,
        total: items.length,
        offset: 0,
        limit: items.length,
      });
    }),
    http.get(yieldApiRoute(`/v1/yields/${avaxNativeStaking.id}`), async () => {
      await mockDelay();
      return HttpResponse.json(avaxNativeStaking);
    }),
    http.get(yieldApiRoute(`/v1/yields/${avaxLiquidStaking.id}`), async () => {
      await mockDelay();
      return HttpResponse.json(avaxLiquidStaking);
    }),
    http.get(yieldApiRoute("/v1/yields/:yieldId/validators"), async (info) => {
      await mockDelay();

      const yieldId = info.params.yieldId as string;
      const validators =
        yieldId === avaxLiquidStaking.id &&
        avaxLiquidStakingValidators.length > 0
          ? yieldApiValidatorsFixture(avaxLiquidStakingValidators)
          : [];

      return HttpResponse.json({
        items: validators,
        total: validators.length,
        offset: 0,
        limit: 20,
      });
    }),
    http.post(yieldApiRoute("/v1/yields/balances"), async ({ request }) => {
      const { queries } = (await request.json()) as {
        queries: ReadonlyArray<{ network: string }>;
      };
      await mockDelay();
      return HttpResponse.json({
        items: queries.some(({ network }) => network === token.network)
          ? [
              {
                yieldId: avaxLiquidStaking.id,
                balances: avaxLiquidStakingBalances,
              },
            ]
          : [],
        errors: [],
      });
    }),
    http.post(
      yieldApiRoute(`/v1/yields/${avaxLiquidStaking.id}/balances`),
      async () => {
        await mockDelay();
        return HttpResponse.json({
          yieldId: avaxLiquidStaking.id,
          balances: avaxLiquidStakingBalances,
        });
      }
    ),
    http.post(yieldApiRoute("/v1/actions/manage"), async (info) => {
      const data = (await info.request.json()) as ManageActionCommand;
      await mockDelay();

      return HttpResponse.json({
        ...yieldApiActionFixture({
          id: pendingAction.id,
          yieldId: data.yieldId,
          type: pendingAction.type,
          address: data.address,
          amount: pendingAction.amount?.toFixed() ?? null,
          amountRaw: pendingAction.amountRaw?.toString() ?? null,
          amountUsd: pendingAction.amountUsd?.toFixed() ?? null,
          transactions: [
            yieldApiTransactionFixture({
              id: EArray.getUnsafe(pendingAction.transactions, 0).id,
              network: EArray.getUnsafe(pendingAction.transactions, 0).network,
              type: "CLAIM_REWARDS",
              status: "CREATED",
              unsignedTransaction:
                '{"from":"0xcaA141ece9fEE66D15f0257F5c6C48E26784345C","gasLimit":"0x0193e0","to":"0x7D2382b1f8Af621229d33464340541Db362B4907","data":"0x00f714ce00000000000000000000000000000000000000000000000000037cb07e6e4276000000000000000000000000caa141ece9fee66d15f0257f5c6c48e26784345c","nonce":89,"type":2,"maxFeePerGas":"0xbfa6de","maxPriorityFeePerGas":"0x0f4240","chainId":43114}',
            }),
          ],
          rawArguments: data.arguments ?? null,
          createdAt: pendingAction.createdAt,
          completedAt: pendingAction.completedAt,
          status: pendingAction.status,
        }),
      });
    }),
    http.put(
      yieldApiRoute("/v1/transactions/:transactionId/submit-hash"),
      async (info) => {
        await mockDelay();

        const transactionId = info.params.transactionId as string;

        return HttpResponse.json({
          ...yieldApiTransactionFixture({
            type: "CLAIM_REWARDS",
            network: EArray.getUnsafe(pendingAction.transactions, 0).network,
            status: "BROADCASTED",
            id: transactionId,
            hash: TransactionHash.make("transaction_hash"),
          }),
        });
      }
    ),
    http.get(yieldApiRoute("/v1/transactions/:transactionId"), async (info) => {
      const transactionId = info.params.transactionId as string;
      return HttpResponse.json({
        ...yieldApiTransactionFixture({
          id: transactionId,
          type: "CLAIM_REWARDS",
          explorerUrl:
            "https://snowtrace.dev/tx/0x5c2e4ac81fa12b8e935e1cf5e39eda4594d75e82da0c9b44c6d85f20214452fb",
          network: token.network,
          hash: TransactionHash.make(
            "0x5c2e4ac81fa12b8e935e1cf5e39eda4594d75e82da0c9b44c6d85f20214452fb"
          ),
          status: "CONFIRMED",
        }),
      });
    })
  );

  let currentChainId = 43114;

  const getCurrentChainId = () => currentChainId;
  const setCurrentChainId = (chainId: number) => {
    currentChainId = chainId;
  };

  type SwitchAnswer = "approved" | "declined";
  let switchAnswer: Promise<SwitchAnswer> = Promise.resolve("approved");
  /** Leaves network switches unanswered until the returned function answers. */
  const holdSwitch = () => {
    const { promise, resolve } = Promise.withResolvers<SwitchAnswer>();
    switchAnswer = promise;
    return resolve;
  };

  const requestFn = vitest.fn(
    async ({ method, params }: { method: string; params: unknown }) => {
      await waitForMs(500);

      switch (method) {
        case "eth_sendTransaction":
          return "transaction_hash";
        case "eth_chainId":
          return currentChainId;
        case "eth_requestAccounts":
          return [account];
        case "wallet_switchEthereumChain": {
          if ((await switchAnswer) === "declined") {
            throw new UserRejectedRequestError(new Error("Declined"));
          }
          const chainParams = params as { chainId: number }[];
          currentChainId = Number(chainParams[0]?.chainId);

          return currentChainId;
        }
        default:
          throw new Error("unhandled method");
      }
    }
  );

  const customConnectors = mockWalletListFactory({
    accounts: [account],
    requestFn,
  });

  const setUrl = (
    params:
      | {
          yieldId: string;
          accountId: string;
          balanceId?: string;
          pendingaction?: string;
          network?: never;
        }
      | {
          network: string;
          yieldId?: never;
          accountId?: never;
          balanceId?: never;
          pendingaction?: never;
        }
  ) => _setUrl(params);

  return {
    customConnectors,
    setUrl,
    avaxLiquidStaking,
    avaxLiquidStakingRewardRate,
    avaxLiquidStakingValidators,
    avaxNativeStaking,
    avaxNativeStakingRewardRate,
    outputToken,
    account,
    requestFn,
    setCurrentChainId,
    getCurrentChainId,
    holdSwitch,
  };
};
