import { DateTime, Schema } from "effect";
import { describe, expect, it } from "vitest";

import { BorrowActivityAction } from "../../../../src/domain/borrow/responses.ts";
import type { ActionTransaction } from "../../../../src/domain/earn/action-models.ts";
import { ExternalRequest } from "../../../../src/domain/earn/external-request.ts";
import { EarnValidator } from "../../../../src/domain/earn/validator.ts";
import { TransactionHash } from "../../../../src/domain/identity/identifiers.ts";
import { projectActivityActionDetails } from "../../../../src/features/activity/model/activity-action-details.ts";
import type {
  BorrowActivityItem,
  YieldActivityItem,
} from "../../../../src/features/activity/model/activity-action.ts";
import {
  makeBorrowMarket,
  usdcTokenAddress,
} from "../../../fixtures/borrow.ts";
import {
  confidentialFixture,
  confidentialYieldFixture,
  yieldApiActionFixture,
  yieldApiProviderFixture,
  yieldApiTransactionFixture,
  yieldApiValidatorFixture,
  yieldApiYieldFixture,
} from "../../../fixtures/index.ts";

const makeItem = (
  overrides: Parameters<typeof yieldApiActionFixture>[0] = {},
  withYield = true
): YieldActivityItem => {
  const yieldData = yieldApiYieldFixture();
  return {
    _tag: "yield",
    actionData: yieldApiActionFixture({
      yieldId: yieldData.id,
      ...overrides,
    }),
    validatorsData: [],
    walletScope: {} as never,
    yieldData: withYield ? yieldData : null,
  };
};

const presentationTime = {
  now: DateTime.makeUnsafe("2026-08-27T10:00:00.000Z"),
  timeZone: DateTime.zoneMakeNamedUnsafe("UTC"),
};

describe("Activity action details projection", () => {
  it("projects a receipt with transactions in step order", () => {
    const supply = yieldApiTransactionFixture({
      id: "supply",
      status: "FAILED",
      stepIndex: 1,
      type: "SUPPLY",
    });
    const approval = yieldApiTransactionFixture({
      broadcastedAt: DateTime.makeUnsafe("2026-08-26T10:05:00.000Z"),
      hash: TransactionHash.make("0xabc"),
      id: "approval",
      status: "CONFIRMED",
      stepIndex: 0,
      type: "APPROVAL",
    });
    const view = projectActivityActionDetails({
      item: makeItem({
        amount: "1000000000000000.123456789",
        createdAt: DateTime.makeUnsafe("2026-08-26T10:00:00.000Z"),
        status: "FAILED",
        transactions: [supply, approval],
        type: "UNSTAKE",
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      amount: "\u22121000T",
      canContinue: false,
      statusLabel: "failed",
      transactions: [
        {
          broadcastedAt: "Aug 26, 2026, 10:05 AM",
          hash: "0xabc",
          id: "approval",
          status: "confirmed",
          type: "APPROVAL",
        },
        { broadcastedAt: null, id: "supply", status: "failed", type: "SUPPLY" },
      ],
      transactionsSummary: { _tag: "failed", count: 1 },
    });
  });

  it("reads a transaction declined in the wallet as cancelled, not failed", () => {
    const view = projectActivityActionDetails({
      item: makeItem({
        status: "FAILED",
        transactions: [
          yieldApiTransactionFixture({
            error: "User rejected the request.",
            id: "stake",
            status: "FAILED",
            type: "STAKE",
          }),
        ],
        type: "STAKE",
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      transactions: [
        {
          errorReason: "cancelled_in_wallet",
          id: "stake",
          status: "cancelled",
        },
      ],
      transactionsSummary: { _tag: "total", count: 1 },
    });
  });

  it.each([
    { status: "WAITING_FOR_SIGNATURE", waits: true },
    { status: "SKIPPED", waits: false },
  ] as const)(
    "waits for the host's approval of a $status step: $waits",
    ({ status, waits }) => {
      const [transaction] = projectActivityActionDetails({
        item: makeItem({
          transactions: [
            yieldApiTransactionFixture({
              external: ExternalRequest.cases.Pending.make({
                id: "workspace:approval",
              }),
              status,
              type: "APPROVAL",
            }),
          ],
        }),
        locale: "en-US",
        presentationTime,
      }).transactions;

      expect(
        transaction?._tag === "yield" && transaction.externalRequest !== null
      ).toBe(waits);
    }
  );

  it("rounds the amount down with the Widget language separators", () => {
    const view = projectActivityActionDetails({
      item: makeItem({ amount: "1234.56789", type: "STAKE" }),
      locale: "fr",
      presentationTime,
    });

    // French groups digits with U+202F and uses a decimal comma.
    expect(view.amount).toBe("+1\u202f234,5678");
  });

  it("lists the fiat value, the provider and the validators", () => {
    const yieldData = {
      ...yieldApiYieldFixture(),
      provider: yieldApiProviderFixture({ name: "Lido" }),
    };
    const { name: _name, ...unnamedValidator } = yieldApiValidatorFixture({
      address: "0x12345678cdef",
    });
    const view = projectActivityActionDetails({
      item: {
        ...makeItem({ amount: "2", amountUsd: "64.5", type: "STAKE" }),
        validatorsData: [
          yieldApiValidatorFixture({ name: "Chorus One" }),
          unnamedValidator,
        ].map((validator) => Schema.decodeSync(EarnValidator)(validator)),
        yieldData,
      },
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      amountFiat: "$64.50",
      provider: { logo: yieldData.provider.logoURI ?? null, name: "Lido" },
      validators: [
        expect.objectContaining({ name: "Chorus One" }),
        expect.objectContaining({ name: "0x12…cdef" }),
      ],
    });
  });

  it("lists no fiat value, provider or validators it does not know", () => {
    const view = projectActivityActionDetails({
      item: makeItem({ amount: "2", amountUsd: null }, false),
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      amountFiat: null,
      provider: null,
      validators: [],
    });
  });

  it("orders steps without a step index last, then by creation time", () => {
    const withoutStepIndex = ({
      stepIndex: _stepIndex,
      ...transaction
    }: ActionTransaction): ActionTransaction => transaction;
    const later = withoutStepIndex(
      yieldApiTransactionFixture({
        createdAt: DateTime.makeUnsafe("2026-08-26T10:02:00.000Z"),
        id: "later",
      })
    );
    const earlier = withoutStepIndex(
      yieldApiTransactionFixture({
        createdAt: DateTime.makeUnsafe("2026-08-26T10:01:00.000Z"),
        id: "earlier",
      })
    );
    const indexed = yieldApiTransactionFixture({ id: "indexed", stepIndex: 3 });
    const view = projectActivityActionDetails({
      item: makeItem({ transactions: [later, indexed, earlier] }),
      locale: "en-US",
      presentationTime,
    });

    expect(view.transactions.map(({ id }) => id)).toEqual([
      "indexed",
      "earlier",
      "later",
    ]);
  });

  it.each([
    [["CONFIRMED", "CONFIRMED"], { _tag: "allConfirmed", count: 2 }],
    [["CONFIRMED", "BROADCASTED", "FAILED"], { _tag: "failed", count: 1 }],
    [["CONFIRMED", "BLOCKED"], { _tag: "failed", count: 1 }],
    [["CONFIRMED", "BROADCASTED"], { _tag: "inProgress", count: 1 }],
    [["CONFIRMED", "SKIPPED"], { _tag: "total", count: 2 }],
    [["CONFIRMED", "CREATED"], { _tag: "total", count: 2 }],
  ] as const)("summarizes %j as %j", (statuses, summary) => {
    const view = projectActivityActionDetails({
      item: makeItem({
        transactions: statuses.map((status) =>
          yieldApiTransactionFixture({ status })
        ),
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view.transactionsSummary).toEqual(summary);
  });

  it("presents an expired waiting action without Continue", () => {
    const view = projectActivityActionDetails({
      item: makeItem({
        createdAt: DateTime.makeUnsafe("2026-08-20T10:00:00.000Z"),
        status: "WAITING_FOR_NEXT",
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view.statusLabel).toBe("expired");
    expect(view.canContinue).toBe(false);
  });

  it("asks for a fresh Review of an ordinary action whose next step expired", () => {
    const view = projectActivityActionDetails({
      item: makeItem({
        createdAt: DateTime.makeUnsafe("2026-08-27T09:00:00.000Z"),
        status: "WAITING_FOR_NEXT",
        transactions: [
          yieldApiTransactionFixture({
            expiresAt: DateTime.makeUnsafe("2026-08-27T09:20:00.000Z"),
            status: "CREATED",
            unsignedTransaction: "0xpayload",
          }),
        ],
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      canContinue: false,
      continuationExpired: true,
      statusLabel: "expired",
    });
  });

  it("asks for a fresh Review of an ordinary Solana action a minute after its creation", () => {
    const createdAt = DateTime.subtract(presentationTime.now, { seconds: 61 });
    const view = projectActivityActionDetails({
      item: makeItem({
        createdAt,
        status: "WAITING_FOR_NEXT",
        transactions: [
          yieldApiTransactionFixture({
            createdAt,
            network: "solana",
            status: "CREATED",
            unsignedTransaction: "payload",
          }),
        ],
      }),
      locale: "en-US",
      presentationTime,
    });

    expect(view).toMatchObject({
      canContinue: false,
      continuationExpired: true,
      statusLabel: "expired",
    });
  });

  it("keeps an action-only receipt when Yield metadata is unavailable", () => {
    const view = projectActivityActionDetails({
      item: makeItem(
        {
          createdAt: DateTime.makeUnsafe("2026-08-27T09:00:00.000Z"),
          status: "WAITING_FOR_NEXT",
        },
        false
      ),
      locale: "en-US",
      presentationTime,
    });

    expect(view.canContinue).toBe(false);
    expect(view.continuationUnavailable).toBe(true);
  });

  it("presents an expired waiting action when Yield metadata is unavailable", () => {
    const view = projectActivityActionDetails({
      item: makeItem(
        {
          createdAt: DateTime.makeUnsafe("2026-08-20T10:00:00.000Z"),
          status: "WAITING_FOR_NEXT",
        },
        false
      ),
      locale: "en-US",
      presentationTime,
    });

    expect(view.statusLabel).toBe("expired");
    expect(view.canContinue).toBe(false);
    expect(view.continuationUnavailable).toBe(false);
  });

  it.each([
    [
      "private withdrawal",
      "UNSTAKE",
      confidentialFixture.cUsdc.address,
      { _tag: "private_withdrawal_requested", tokenSymbol: "cUSDC" },
      "awaiting_settlement",
      null,
    ],
    [
      "instant withdrawal",
      "UNSTAKE",
      confidentialFixture.usdc.address,
      { _tag: "withdrew", tokenSymbol: "USDC" },
      "completed",
      "Aug 26, 2026, 10:05 AM",
    ],
  ] as const)(
    "keeps a confirmed confidential %s receipt to what settled",
    (_, type, outputToken, title, statusLabel, completedAt) => {
      const yieldData = confidentialYieldFixture();
      const view = projectActivityActionDetails({
        item: {
          _tag: "yield",
          actionData: yieldApiActionFixture({
            completedAt: DateTime.makeUnsafe("2026-08-26T10:05:00.000Z"),
            rawArguments: { outputToken },
            status: "SUCCESS",
            transactions: [yieldApiTransactionFixture({ status: "CONFIRMED" })],
            type,
            yieldId: yieldData.id,
          }),
          validatorsData: [],
          walletScope: {} as never,
          yieldData,
        },
        locale: "en-US",
        presentationTime,
      });

      expect(view).toMatchObject({
        completedAt,
        statusLabel,
        title,
        // The receipt's icon is the token its title names.
        titleToken: { symbol: title.tokenSymbol },
        // An exit counts the vault shares it redeems.
        amountTokenSymbol: confidentialFixture.cShare.symbol,
        transactions: [{ status: "confirmed" }],
      });
    }
  );

  it.each([
    [
      "deposit",
      "STAKE",
      undefined,
      "DEPOSIT_SETTLED",
      { _tag: "deposited", tokenSymbol: "cUSDC" },
      "completed",
      { canceledAt: null, completedAt: "Aug 27, 2026, 08:00 AM" },
    ],
    [
      "deposit",
      "STAKE",
      undefined,
      "DEPOSIT_CANCELLED",
      { _tag: "deposit_canceled", tokenSymbol: "cUSDC" },
      "canceled",
      { canceledAt: "Aug 27, 2026, 08:00 AM", completedAt: null },
    ],
    [
      "private withdrawal",
      "UNSTAKE",
      confidentialFixture.cUsdc.address,
      "REDEMPTION_SETTLED",
      { _tag: "withdrew", tokenSymbol: "cUSDC" },
      "completed",
      { canceledAt: null, completedAt: "Aug 27, 2026, 08:00 AM" },
    ],
    [
      "private withdrawal",
      "UNSTAKE",
      confidentialFixture.cUsdc.address,
      "REDEMPTION_CANCELLED",
      { _tag: "private_withdrawal_canceled", tokenSymbol: "cUSDC" },
      "canceled",
      { canceledAt: "Aug 27, 2026, 08:00 AM", completedAt: null },
    ],
  ] as const)(
    "dates a confidential %s its batch resolved with %s at the event",
    (_, type, outputToken, eventType, title, statusLabel, times) => {
      const yieldData = confidentialYieldFixture();
      const view = projectActivityActionDetails({
        item: {
          _tag: "yield",
          actionData: yieldApiActionFixture({
            completedAt: DateTime.makeUnsafe("2026-08-26T10:05:00.000Z"),
            events: [
              {
                id: "event",
                occurredAt: "2026-08-27T08:00:00.000Z",
                transactionHash: "0xsettle",
                type: eventType,
              },
            ],
            rawArguments: outputToken
              ? { outputToken }
              : { inputToken: confidentialFixture.cUsdc.address },
            status: "SUCCESS",
            type,
            yieldId: yieldData.id,
          }),
          validatorsData: [],
          walletScope: {} as never,
          yieldData,
        },
        locale: "en-US",
        presentationTime,
      });

      expect(view).toMatchObject({ ...times, statusLabel, title });
    }
  );

  it("projects a Borrow receipt with market, fees, LTV and health factor changes", () => {
    const market = makeBorrowMarket({
      id: "morpho-weth-usdc",
      integrationId: "morpho-borrow",
      type: "isolated",
    });
    const item: BorrowActivityItem = {
      _tag: "borrow",
      actionData: Schema.decodeSync(BorrowActivityAction)({
        action: "supplyAndBorrow",
        address: "0x0000000000000000000000000000000000000001",
        createdAt: "2026-08-26T10:00:00.000Z",
        id: "borrow-action",
        integrationId: "morpho-borrow",
        metadata: {
          currentHealthFactor: null,
          currentLtv: "0",
          feeAmount: "0",
          originationFeeAmount: "1.2",
          predictedHealthFactor: "1.6",
          predictedLtv: "0.5",
        },
        rawArguments: {
          amount: "100",
          marketId: market.id,
          tokenAddress: usdcTokenAddress,
        },
        status: "SUCCESS",
        transactions: [
          {
            id: "approval",
            network: "ethereum",
            status: "CONFIRMED",
            type: "APPROVAL",
          },
          {
            id: "bundle",
            network: "ethereum",
            status: "CONFIRMED",
            type: "BUNDLE",
          },
        ],
      }),
      integration: null,
      market,
      network: "ethereum",
      token: market.loanToken,
      walletScope: {} as never,
    };

    expect(
      projectActivityActionDetails({ item, locale: "en-US", presentationTime })
    ).toMatchObject({
      amount: "+100",
      borrow: {
        collateralFee: null,
        healthFactor: "1.6",
        ltv: "0% → 50%",
        market: "WETH / USDC",
        originationFee: "1.2 USDC",
      },
      canContinue: false,
      completedAt: null,
      network: "ethereum",
      statusLabel: "completed",
      amountTokenSymbol: "USDC",
      transactions: [
        {
          _tag: "borrow",
          explorerUrl: null,
          id: "approval",
          status: "confirmed",
          type: "APPROVAL",
        },
        { _tag: "borrow", id: "bundle", type: "BUNDLE" },
      ],
      transactionsSummary: { _tag: "allConfirmed", count: 2 },
    });
  });
});
