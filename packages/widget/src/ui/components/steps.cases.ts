import { sampleCases } from "../case-samples.ts";
import { Steps } from "../index.ts";

const statusLabels = {
  idle: "Waiting",
  active: "In progress",
  signing: "Waiting for signature",
  failed: "Failed",
  cancelled: "Cancelled",
  done: "Done",
} as const;

const label = "Transaction progress";
const link = {
  href: "https://etherscan.io/tx/0x1",
  label: "View on explorer",
  newTabLabel: "opens in a new tab",
};

export const StepsCases = sampleCases("Steps", {
  inProgress: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        { id: "sign", label: "Approve in your wallet", status: "done" },
        {
          id: "submit",
          label: "Submitting",
          status: "active",
          stage: "submitting",
        },
        { id: "confirm", label: "Confirming", status: "idle" },
      ],
    }),
  signing: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        { id: "sign", label: "Approve in your wallet", status: "signing" },
        { id: "confirm", label: "Confirming", status: "idle" },
      ],
    }),
  confirming: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        {
          id: "submit",
          label: "Submitted",
          status: "active",
          stage: "confirming",
        },
        { id: "confirm", label: "Confirming", status: "idle" },
      ],
    }),
  failed: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        { id: "sign", label: "Approve in your wallet", status: "done" },
        {
          id: "submit",
          label: "Submitting",
          status: "failed",
          description: "The network rejected the transaction.",
        },
      ],
    }),
  withStateAndHash: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        {
          id: "submit",
          label: "Stake",
          status: "done",
          state: "Confirmed",
          reference: "0x1f98…F984",
          link,
        },
        { id: "next", label: "Claim", status: "idle" },
      ],
    }),
  cancelled: (h) =>
    Steps(h, {
      label,
      statusLabels,
      steps: [
        { id: "sign", label: "Approve in your wallet", status: "cancelled" },
      ],
    }),
});
