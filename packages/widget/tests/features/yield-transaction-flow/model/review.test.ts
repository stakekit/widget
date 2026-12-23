import { describe, expect, it } from "@effect/vitest";
import { AsyncResult } from "effect/reactivity";

import { addressOnlyValidator } from "../../../../src/domain/earn/validator.ts";
import { exactDecimal } from "../../../../src/domain/finance/exact.ts";
import { Prices } from "../../../../src/domain/finance/prices.ts";
import { ValidatorAddress } from "../../../../src/domain/identity/identifiers.ts";
import { yieldKycGate } from "../../../../src/features/kyc/model/kyc-gate.ts";
import {
  reviewReadiness,
  gasShortfall,
  pendingReviewView,
  type ReviewInput,
  type ReviewView,
  reviewView,
} from "../../../../src/features/yield-transaction-flow/model/review.ts";
import { standaloneTranslator } from "../../../../src/services/translation/widget-translation.ts";
import {
  address,
  claimFlow,
  enterFlow,
  enterIntake,
  exitFlow,
  previewedAction,
  receiptStake,
  stake,
  vault,
  vaultAction,
  vaultEnterFlow,
} from "../fixtures.ts";

const { t } = standaloneTranslator();

const kycSubject = {
  address,
  yieldDto: {
    ...stake,
    mechanics: {
      ...stake.mechanics,
      requirements: { ...stake.mechanics.requirements, kycRequired: true },
    },
  },
};
const approved = AsyncResult.success({ kycStatus: "approved" as const });
const passed = yieldKycGate(kycSubject, approved);
const pendingKyc = yieldKycGate(
  kycSubject,
  AsyncResult.success({ kycStatus: "pending" as const })
);

const balance = (amount: string) => [
  { token: stake.token, amount: exactDecimal(amount), availableYields: [] },
];

/** An entry Review with its preview loaded and plenty of gas. */
const input = (overrides: Partial<ReviewInput> = {}): ReviewInput => ({
  flow: enterFlow(),
  yieldDto: stake,
  validators: [],
  redelegatesTo: [],
  provider: null,
  preview: { _tag: "Loaded", action: previewedAction() },
  conversion: null,
  now: null,
  kyc: passed,
  gasBalances: balance("10"),
  closed: false,
  walletUnanswered: false,
  prices: new Prices(new Map()),
  campaign: null,
  hideGasFee: false,
  showsAdditionalInfo: false,
  locale: "en",
  t,
  tokenLogo: (token) => ({ name: token.name }),
  ...overrides,
});

const withFees = (
  fee: Partial<NonNullable<(typeof stake.mechanics)["fee"]>>
) => ({
  ...stake,
  mechanics: { ...stake.mechanics, fee: { ...stake.mechanics.fee, ...fee } },
});

const rowLabels = (view: ReviewView) =>
  view.fees?.rows.map(({ label }) => label) ?? null;

describe("Yield review status", () => {
  it("doesn't say nothing was sent while the host still has a request", () => {
    const view = reviewView(input({ closed: true, walletUnanswered: true }));
    expect(view.status?.key).toBe("review.wallet_unanswered");
  });
});

describe("Yield review fees", () => {
  it("offers to retry an unavailable gas balance without hiding the fee or blocking confirmation", () => {
    const view = reviewView(input({ gasBalances: null, gasUnavailable: true }));
    expect(view.status?.retry).toBe("gas");
    expect(view.fees?.rows[0]).toMatchObject({ value: "0.002 ETH" });
    expect(view.cta.disabled).toBe(false);
  });

  it("shows the estimated gas fee of every transaction", () => {
    const view = reviewView(input());

    expect(view.fees?.rows).toEqual([
      {
        label: "Estimated gas fee",
        testId: "estimated_gas_fee",
        value: "0.002 ETH",
      },
    ]);
  });

  it("shows the gas estimate as unavailable once none settled", () => {
    const action = previewedAction();
    const view = reviewView(
      input({
        gasBalances: null,
        preview: {
          _tag: "Loaded",
          action: {
            ...action,
            transactions: action.transactions.map((transaction) => {
              const { gasEstimate, ...rest } = transaction;
              return gasEstimate === undefined ? transaction : rest;
            }),
          },
        },
      })
    );

    expect(view.fees?.rows[0]).toMatchObject({ value: "Unavailable" });
    expect(view.cta).toMatchObject({ disabled: false, loading: false });
  });

  it("keeps Confirm and the gas row busy until the gas balance is known", () => {
    const view = reviewView(input({ gasBalances: null }));

    expect(view.fees?.rows[0]).toMatchObject({ loading: true });
    expect(view.cta).toMatchObject({ disabled: true, loading: true });
    expect(view.status?.key).toBe("review.checking_details");
  });

  it("hides the gas estimate but keeps protocol fees when the host hides it", () => {
    const view = reviewView(
      input({
        hideGasFee: true,
        yieldDto: withFees({ deposit: exactDecimal("0.5") }),
      })
    );

    expect(rowLabels(view)).toEqual(["Deposit fee"]);
    expect(view.fees?.rows[0]).toMatchObject({ value: "0.50%" });
  });

  it("drops the empty Fees section when the gas estimate was the only fee", () => {
    expect(reviewView(input({ hideGasFee: true })).fees).toBeNull();
  });

  it("keeps the Fees section while protocol fees load", () => {
    const view = reviewView(
      input({ hideGasFee: true, preview: { _tag: "Loading" } })
    );

    expect(view.fees).toEqual({ loading: true, rows: [] });
  });

  it("still warns about insufficient gas when the estimate is hidden", () => {
    const view = reviewView(
      input({ hideGasFee: true, gasBalances: balance("0.001") })
    );

    expect(view.status?.key).toBe("review.gas_warning");
  });

  it("lists an exit's withdrawal fee beside the gas fee, explained", () => {
    const view = reviewView(
      input({
        flow: exitFlow(),
        yieldDto: withFees({ withdrawal: exactDecimal("0.1") }),
      })
    );

    expect(rowLabels(view)).toEqual(["Estimated gas fee", "Withdrawal fee"]);
    expect(view.fees?.rows[1]?.info?.label).toBe("About Withdrawal fee");
  });

  it("lists no withdrawal fee when the yield charges none", () => {
    expect(rowLabels(reviewView(input({ flow: exitFlow() })))).toEqual([
      "Estimated gas fee",
    ]);
  });
});

describe("Yield review gas warning", () => {
  it("offers a retry rather than predicting failure without a matching gas balance", () => {
    const other = {
      token: { ...stake.token, symbol: "USDC" },
      amount: exactDecimal("0"),
      availableYields: [],
    };
    for (const gasBalances of [[], [other]]) {
      const view = reviewView(input({ gasBalances }));
      expect(view.status?.retry).toBe("gas");
      expect(view.cta).toMatchObject({ label: "Confirm", disabled: false });
    }
    const funded = reviewView(input({ gasBalances: [other, ...balance("2")] }));
    expect(funded.status).toBeNull();
    const empty = reviewView(input({ gasBalances: balance("0") }));
    expect(empty.cta.label).toBe("Confirm anyway");
    expect(empty.status?.key).toBe("review.gas_warning");
  });

  it("warns when staking the gas token leaves too little of it for gas", () => {
    // Enough for the 0.002 ETH of gas alone, not once 1 ETH is staked.
    const view = reviewView(input({ gasBalances: balance("1.0015") }));

    expect(view.status?.key).toBe("review.gas_warning");
    expect(view.cta).toMatchObject({
      label: "Confirm anyway",
      variant: "secondary",
      disabled: false,
    });
  });

  it("keeps a full-strength Confirm without a gas warning", () => {
    expect(reviewView(input()).cta).toEqual({
      label: "Confirm",
      variant: "primary",
      disabled: false,
      loading: false,
    });
  });

  it("checks an exit's gas against the whole balance", () => {
    expect(
      gasShortfall({
        balances: balance("0.002"),
        gasToken: stake.mechanics.gasFeeToken,
        flow: exitFlow("1"),
        gasAmount: exactDecimal("0.002"),
      })
    ).toBe(false);
    expect(
      gasShortfall({
        balances: balance("0.002"),
        gasToken: stake.mechanics.gasFeeToken,
        flow: enterFlow("1"),
        gasAmount: exactDecimal("0.002"),
      })
    ).toBe(true);
  });
});

describe("Yield review header", () => {
  const cold = { ...input(), yieldDto: null, entry: null, failed: false };

  it("keeps the exit unit separate from the payout while a linked review loads", () => {
    const exit = exitFlow("2.75");
    const view = pendingReviewView({
      ...cold,
      flow: {
        ...exit,
        intake: {
          ...exit.intake,
          unstakeToken: { ...stake.token, symbol: "vETH" },
          receiveToken: { address: vault.token.address!, symbol: "USDC" },
        },
      },
    });
    expect(view.title).toBe("Exit position");
    expect(view.amount).toBe("2.75 vETH");
    expect(
      view.facts.find((fact) => fact.testId === "review-receive")
    ).toMatchObject({ value: "USDC" });
    expect(view.cta.disabled).toBe(true);
    expect(view.destination).toBeUndefined();
  });

  it("shows the symbol's initials for a receive token the yield does not list", () => {
    const exit = exitFlow();
    const { facts } = reviewView(
      input({
        flow: {
          ...exit,
          intake: {
            ...exit.intake,
            receiveToken: { address: vault.token.address!, symbol: "USDC" },
          },
        },
      })
    );

    expect(
      facts.find((fact) => fact.testId === "review-receive")
    ).toMatchObject({ value: "USDC", logo: { name: "USDC" } });
  });

  it("doesn't invent a claim amount or expose a hidden one on a failed load", () => {
    const claim = claimFlow();
    expect(pendingReviewView({ ...cold, flow: claim }).amount).toBe("ETH");
    const view = pendingReviewView({
      ...cold,
      failed: true,
      flow: {
        ...claim,
        intake: {
          ...claim.intake,
          balanceHidden: true,
          amount: { amount: "99", token: stake.token },
        },
      },
    });
    expect(view.title).toBe("Claim");
    expect(view.amount).toBe("Hidden ETH");
    expect(view.amountFiat).toBeNull();
    expect(view.fees).toBeNull();
    expect(view.status?.retry).toBe("yield");
    expect(view.cta).toMatchObject({ disabled: true, loading: false });
  });

  it("heads the amount with the token being sent, not the yield's", () => {
    const view = reviewView(input({ flow: enterFlow("1.5") }));

    expect(view.amount).toBe(`1.5 ${stake.token.symbol}`);
    expect(view.token).toEqual(stake.token);
  });
});

describe("What an entry's Review says it receives", () => {
  const received = (overrides: Partial<ReviewInput>) =>
    reviewView(input({ flow: enterFlow("6"), ...overrides })).facts.find(
      ({ testId }) => testId === "review-receive"
    )?.value;
  const priced = receiptStake(1.2);
  const cbEthEntry = {
    _tag: "Enter",
    intake: {
      ...enterIntake("6"),
      selectedToken: {
        ...stake.token,
        address: vault.token.address!,
        symbol: "cbETH",
      },
    },
  } as const;

  it("divides the amount by the price of a share, one for a 1:1 receipt", () => {
    expect(received({ yieldDto: priced })).toBe("5 sETH");
    expect(received({ yieldDto: receiptStake(1) })).toBe("6 sETH");
  });

  it.each<[string, Partial<ReviewInput>]>([
    ["the API prices no share", { yieldDto: receiptStake() }],
    ["another token is entered", { yieldDto: priced, flow: cbEthEntry }],
    [
      "the price is of another share",
      { yieldDto: { ...priced, outputToken: vault.token } },
    ],
    [
      "a fee is taken from the deposit",
      {
        yieldDto: {
          ...priced,
          mechanics: withFees({ deposit: exactDecimal("0.5") }).mechanics,
        },
      },
    ],
  ])("names no amount when %s", (_, overrides) => {
    expect(received(overrides)).toBeUndefined();
  });
});

describe("Who runs the reviewed action", () => {
  it("is named by address without a name, never as the yield's provider", () => {
    const view = reviewView(
      input({
        validators: [
          addressOnlyValidator(ValidatorAddress.make("5Hotkey-long-address")),
        ],
      })
    );

    expect(view.attribution?.name).toBe("5Hot…ress");
    expect(view.destination).toMatch(/5Hot…ress/);
  });

  it("is awaited with what the entry earns, by Confirm too", () => {
    const view = reviewView(input({ validators: null }));

    expect(view.attribution).toBeNull();
    expect(view.destination).toBeUndefined();
    expect(
      view.facts.filter(({ loading }) => loading).map(({ label }) => label)
    ).toEqual(["Estimated yearly rewards", "Estimated monthly rewards"]);
    expect(view.cta).toMatchObject({ disabled: true, loading: true });
  });
});

describe("Yield review KYC", () => {
  it("adds the card only when KYC needs attention", () => {
    expect(reviewView(input()).kyc).toBeNull();
    expect(
      reviewView(
        input({
          kyc: yieldKycGate(
            kycSubject,
            AsyncResult.success({ kycStatus: "not_started" as const })
          ),
        })
      ).kyc?.state
    ).toBe("start_kyc");
  });

  it("waits without a card while a passed gate is being re-checked", () => {
    const view = reviewView(
      input({ kyc: yieldKycGate(kycSubject, AsyncResult.waiting(approved)) })
    );

    expect(view.kyc).toBeNull();
    expect(view.cta).toMatchObject({ disabled: true, loading: true });
  });

  it("disables Confirm while KYC blocks, without a busy button", () => {
    const view = reviewView(
      input({
        preview: { _tag: "Idle" },
        kyc: pendingKyc,
      })
    );

    expect(view.cta).toMatchObject({ disabled: true, loading: false });
  });
});

describe("Confirm", () => {
  const action = previewedAction();
  const decision = (overrides: Partial<ReviewInput>) =>
    reviewReadiness(input(overrides)).decision;

  it("hands off the previewed action", () => {
    expect(decision({ preview: { _tag: "Loaded", action } })).toEqual({
      _tag: "HandOff",
      action,
    });
  });

  it("does nothing while the preview loads or KYC blocks", () => {
    expect(decision({ preview: { _tag: "Loading" } })).toEqual({
      _tag: "Rejected",
    });
    expect(decision({ kyc: pendingKyc })).toEqual({
      _tag: "Rejected",
    });
  });

  it("previews again after a failed request, never after an invalid one", () => {
    const retry = reviewView(
      input({ preview: { _tag: "Failed", failure: "Request" } })
    );
    expect(retry.status?.retry).toBe("preview");
    expect(retry.cta.disabled).toBe(true);
    expect(
      decision({ preview: { _tag: "Failed", failure: "Request" } })
    ).toEqual({ _tag: "RetryPreview" });
    expect(
      decision({ preview: { _tag: "Failed", failure: "InvalidAction" } })
    ).toEqual({ _tag: "Rejected" });
    expect(
      reviewView(
        input({ preview: { _tag: "Failed", failure: "InvalidRequest" } })
      ).cta.disabled
    ).toBe(true);
  });
});

/** The approve and wrap a deposit of the underlying token still signs. */
const plannedConversion: ReviewInput["conversion"] = {
  _tag: "Planned",
  pending: ["APPROVAL", "WRAP"],
  gas: exactDecimal("0.002"),
};

describe("a refused action", () => {
  it.each([
    ["any yield", {}],
    [
      "a confidential vault",
      {
        flow: vaultEnterFlow("underlying"),
        yieldDto: vault,
        conversion: plannedConversion,
      },
    ],
  ] as const)("says so, without a retry or a handoff, for %s", (_, flow) => {
    const refused = input({
      ...flow,
      preview: { _tag: "Failed", failure: "Refused" },
    });

    expect(reviewView(refused)).toMatchObject({
      status: {
        key: "review.action_refused",
      },
      cta: { disabled: true },
    });
    expect(reviewView(refused).status?.retry).toBeUndefined();
    expect(reviewReadiness(refused).decision).toEqual({ _tag: "Rejected" });
  });

  it("keeps the words of the API's own error", () => {
    const { status } = reviewView(
      input({
        preview: {
          _tag: "Failed",
          failure: "Refused",
          refusal: "UnauthorizedError",
        },
      })
    );

    expect(status).toEqual({
      key: "errors.UnauthorizedError.title",
      tone: "danger",
    });
  });
});

describe("Confidential vault Review", () => {
  /** A deposit of USDC into the vault, which wraps it first. */
  const deposit = (overrides: Partial<ReviewInput> = {}) =>
    input({
      flow: vaultEnterFlow("underlying"),
      yieldDto: vault,
      preview: { _tag: "Loaded", action: vaultAction },
      conversion: plannedConversion,
      ...overrides,
    });
  const signatures = (view: ReviewView) =>
    view.facts.find(({ testId }) => testId === "review-signatures");

  it("adds the approve and wrap to the gas and the signatures", () => {
    const view = reviewView(deposit());

    expect(view.fees?.rows[0]).toMatchObject({ value: "0.012 ETH" });
    expect(signatures(view)).toMatchObject({ value: "3" });
  });

  it("keeps the gas and signatures busy while the conversion is planned", () => {
    const view = reviewView(deposit({ conversion: { _tag: "Loading" } }));

    expect(view.fees?.rows[0]).toMatchObject({ loading: true });
    expect(signatures(view)).toMatchObject({ loading: true });
    expect(view.cta).toMatchObject({ disabled: true, loading: true });
  });

  it("shows no gas when the conversion could not be priced", () => {
    const view = reviewView(
      deposit({
        conversion: { _tag: "Planned", pending: ["WRAP"], gas: null },
      })
    );

    expect(view.fees?.rows[0]).toMatchObject({ value: "Unavailable" });
    expect(signatures(view)).toMatchObject({ value: "2" });
  });

  it("lets Confirm hand Steps an action Review could not prepare", () => {
    const failed = deposit({
      preview: { _tag: "Failed", failure: "Request" },
    });

    expect(reviewView(failed).cta.disabled).toBe(false);
    expect(reviewReadiness(failed).decision).toEqual({
      _tag: "HandOff",
      action: null,
    });
  });
});
