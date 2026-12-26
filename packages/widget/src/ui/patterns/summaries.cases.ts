import { Schema } from "effect";

import {
  brokenImage,
  networkLogo,
  providerLogo,
  tokenLogo,
  walletLogo,
} from "../case-images.ts";
import { controlledCases, sampleCases } from "../case-samples.ts";
import {
  CompleteSummary,
  FlowSteps,
  Meter,
  PositionSummary,
  ReviewSummary,
  Text,
} from "../index.ts";

const token = { name: "ETH", src: tokenLogo, networkSrc: networkLogo };
const validator = {
  name: "Chorus One",
  src: providerLogo,
  shape: "square" as const,
};

export const PositionSummaryCases = sampleCases("PositionSummary", {
  default: (h) =>
    PositionSummary(h, {
      label: "Your position",
      value: "$2,100.00",
      subvalue: "1.2 ETH",
      badge: "4.06% APY",
      rows: [
        { label: "Earned", value: "0.02 ETH" },
        { label: "Projected yearly", value: "0.05 ETH", tone: "success" },
      ],
    }),
  narrow: (h) =>
    h.div.attr("style", "width:320px").children(
      PositionSummary(h, {
        label: "Your position",
        value: "$2,100.00",
        subvalue: "1.2 ETH",
        badge: "4.06% APY",
      })
    ),
  dust: (h) =>
    PositionSummary(h, {
      label: "Your position",
      value: "<$0.01",
      subvalue: "0.000000000000000001 ETH",
    }),
  notEarning: (h) =>
    PositionSummary(h, {
      label: "Your position",
      value: "$2,100.00",
      badge: "Not earning",
      badgeTone: "warning",
    }),
  withMetricsAndGauge: (h) =>
    PositionSummary(h, {
      label: "Collateral",
      value: "$5,000.00",
      metrics: [
        { label: "Debt", value: "$2,100.00" },
        { label: "Health factor", value: "1.42", tone: "warning" },
      ],
      content: Meter(h, {
        label: "Loan to value",
        value: 42,
        valueText: "42%",
      }),
    }),
  loading: (h) =>
    PositionSummary(h, {
      label: "Your position",
      value: "",
      metrics: [{ label: "Debt", value: "" }],
      loading: true,
    }),
});

export const ReviewSummaryCases = sampleCases("ReviewSummary", {
  default: (h) =>
    ReviewSummary(h, {
      title: "Stake",
      amount: "1.5 ETH",
      amountFiat: "$2,420.00",
      destination: "Lido Staked ETH via Lido",
      facts: [
        { label: "Reward rate", value: "4.06% APY", tone: "success" },
        { label: "You receive", value: "1.5 stETH" },
      ],
      fees: {
        heading: "Fees",
        rows: [{ label: "Network fee", value: "0.0003 ETH ($0.52)" }],
      },
    }),
  tokenBesideAmount: (h) =>
    ReviewSummary(h, { title: "Stake", amount: "1.5 ETH", token }),
  checkingTransaction: (h) =>
    ReviewSummary(h, {
      title: "Stake",
      amount: "1.5 ETH",
      token,
      destinationLoading: true,
      facts: [{ label: "Wallet signatures", loading: true }],
      fees: {
        heading: "Fees",
        rows: [{ label: "Network fee", loading: true }],
      },
    }),
  withImpact: (h) =>
    ReviewSummary(h, {
      title: "Borrow",
      amount: "500 USDC",
      facts: [{ label: "Collateral", value: "1.5 ETH" }],
      impact: {
        heading: "After borrowing",
        rows: [{ label: "Loan to value", value: "12% → 30%" }],
      },
      fees: {
        heading: "Fees",
        rows: [{ label: "Network fee", loading: true }],
      },
    }),
  loadingFees: (h) =>
    ReviewSummary(h, {
      title: "Stake",
      amount: "1.5 ETH",
      fees: { heading: "Fees", rows: [], loading: true },
    }),
  loadingOneFee: (h) =>
    ReviewSummary(h, {
      title: "Stake",
      amount: "1.5 ETH",
      fees: {
        heading: "Fees",
        rows: [
          { label: "Network fee", loading: true },
          { label: "Provider fee", value: "10%" },
        ],
      },
    }),
  underPageHeading: (h) =>
    ReviewSummary(h, { title: "Stake", as: "h3", amount: "1.5 ETH" }),
  longAmountNarrow: (h) =>
    h.div.attr("style", "width:320px").children(
      ReviewSummary(h, {
        title: "Unstake",
        amount: "1.123456789012345678 ETH",
        token,
      })
    ),
  withProvider: (h) =>
    ReviewSummary(h, {
      title: "Stake",
      amount: "10 ATOM",
      destination: "Chorus One",
      provider: validator,
    }),
});

const stateLabels = {
  pending: "Waiting",
  active: "Confirming",
  signing: "Waiting for signature",
  broadcasting: "Broadcasting",
  done: "Confirmed",
  failed: "Failed",
  cancelled: "Cancelled in wallet",
} as const;

const flow = { label: "Transaction progress", stateLabels } as const;
const explorerLink = {
  label: "View on explorer",
  newTabLabel: "opens in a new tab",
};
const progressLabel = ({
  confirmed,
  total,
}: Readonly<{ confirmed: number; total: number }>) =>
  `${confirmed} of ${total} confirmed`;

export const FlowStepsCases = sampleCases("FlowSteps", {
  pending: (h) =>
    FlowSteps(h, {
      ...flow,
      steps: [{ id: "stake", label: "Stake", state: "pending" }],
    }),
  signing: (h) =>
    FlowSteps(h, {
      ...flow,
      steps: [{ id: "stake", label: "Stake", state: "signing" }],
    }),
  sending: (h) =>
    FlowSteps(h, {
      ...flow,
      progressLabel,
      steps: [
        { id: "approve", label: "Approve", state: "broadcasting" },
        { id: "stake", label: "Stake", state: "pending" },
      ],
    }),
  sentWithHash: (h) =>
    FlowSteps(h, {
      ...flow,
      explorerLink,
      progressLabel,
      steps: [
        {
          id: "approve",
          label: "Approve",
          state: "done",
          hash: "0x12…89ab",
          explorerUrl: "https://etherscan.io/tx/0x1",
        },
        { id: "stake", label: "Stake", state: "active", hash: "0x34…cdef" },
      ],
    }),
  failed: (h) =>
    FlowSteps(h, {
      ...flow,
      steps: [
        {
          id: "stake",
          label: "Stake",
          state: "failed",
          message: "The network rejected the transaction.",
        },
      ],
    }),
  cancelled: (h) =>
    FlowSteps(h, {
      ...flow,
      steps: [{ id: "stake", label: "Stake", state: "cancelled" }],
    }),
  withSummary: (h) =>
    FlowSteps(h, {
      ...flow,
      summary: { title: "Stake 0.01 ETH", detail: "via Lido", token },
      steps: [{ id: "stake", label: "Stake", state: "active" }],
      details: [
        { label: "Amount", value: "0.01 ETH" },
        { label: "Network fee", value: "0.0003 ETH" },
      ],
    }),
  awaitingSignature: (h) =>
    FlowSteps(h, {
      ...flow,
      summary: {
        title: "Stake 10 ATOM",
        detail: "Chorus One",
        provider: validator,
      },
      steps: [{ id: "stake", label: "Stake", state: "signing" }],
      signaturePrompt: {
        title: "Check your wallet",
        description: "Approve the Stake transaction in Keplr",
        wallet: { name: "Keplr", logo: walletLogo },
      },
    }),
  awaitingUnknownWallet: (h) =>
    FlowSteps(h, {
      ...flow,
      steps: [{ id: "stake", label: "Stake", state: "signing" }],
      signaturePrompt: {
        title: "Check your wallet",
        description: "Approve the Stake transaction in your wallet",
      },
    }),
});

const transactions = {
  heading: "Transactions",
  newTabLabel: "opens in a new tab",
  items: [
    {
      id: "approve",
      label: "Approve",
      href: "https://etherscan.io/tx/0x1",
      viewLabel: "View Approve transaction",
    },
    {
      id: "stake",
      label: "Stake",
      href: "https://etherscan.io/tx/0x2",
      hash: "0x34…cdef",
      viewLabel: "View Stake transaction",
    },
  ],
};

export const CompleteSummaryCases = sampleCases("CompleteSummary", {
  tokenMark: (h) =>
    CompleteSummary(h, {
      title: "Successfully staked 0.5 ETH",
      mark: { name: "ETH", tokenSrc: tokenLogo },
      detail: "via Lido",
    }),
  providerMarkFallback: (h) =>
    CompleteSummary(h, {
      title: "Successfully staked 0.5 ETH",
      mark: { name: "ETH", tokenSrc: brokenImage, providerSrc: providerLogo },
    }),
  checkMarkFallback: (h) =>
    CompleteSummary(h, {
      title: "Successfully staked 0.5 ETH",
      mark: { name: "ETH", tokenSrc: brokenImage },
    }),
  validatorAttribution: (h) =>
    CompleteSummary(h, {
      title: "Successfully staked 10 ATOM",
      detail: "Chorus One",
      provider: validator,
    }),
  withPosition: (h) =>
    CompleteSummary(h, {
      title: "Successfully deposited 100 USDC",
      position: {
        heading: "Your position",
        value: "100 USDC",
        caption: "$100.00",
        earnings: { label: "Projected yearly", value: "4.2 USDC ($4.20)" },
      },
    }),
  default: (h) =>
    CompleteSummary(h, {
      title: "Successfully unstaked 0.5 ETH",
      rows: [{ label: "Network fee", value: "0.0003 ETH" }],
      sections: [
        {
          heading: "Your position",
          rows: [{ label: "Staked", value: "1 ETH" }],
        },
      ],
      transactions,
    }),
  withNote: (h) =>
    CompleteSummary(h, {
      title: "Successfully unstaked 0.5 ETH",
      note: "You can withdraw your ETH in about 5 days.",
    }),
  titleOnly: (h) =>
    CompleteSummary(h, { title: "Successfully staked 0.5 ETH" }),
});

/** A summary whose transaction links the caller counts as they open. */
export const CompleteSummaryOpenCases = controlledCases(
  "CompleteSummary",
  Schema.Number,
  {
    opensTransaction: {
      initial: 0,
      view: (h, opened, set) =>
        h.div.children(
          CompleteSummary(h, {
            title: "Successfully staked 0.5 ETH",
            transactions: { ...transactions, onOpen: set(opened + 1) },
          }),
          Text(h, { as: "p" }).children(`Opened ${opened}`)
        ),
    },
  }
);
