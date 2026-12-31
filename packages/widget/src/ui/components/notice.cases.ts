import { sampleCases } from "../case-samples.ts";
import { Button, Notice, Stack } from "../index.ts";
import type { Tone } from "../index.ts";

const body =
  "Unstaked tokens return after the unbonding period, which takes about 21 days on this network.";

export const NoticeCases = sampleCases("Notice", {
  body: (h) => Notice(h, { body: "Rewards are paid out daily." }),
  bodyWraps: (h) => Notice(h, { tone: "warning", body }),
  withTitle: (h) => Notice(h, { title: "Unstaking period", body }),
  withAction: (h) =>
    Notice(h, {
      tone: "danger",
      title: "Transaction failed",
      body: "The network rejected the transaction.",
      actions: [Button(h, { size: "sm", label: "Try again" })],
    }),
  tones: (h) =>
    Stack(h, { gap: 8 }).children(
      ...(
        [
          "neutral",
          "accent",
          "success",
          "warning",
          "danger",
          "info",
        ] as ReadonlyArray<Tone>
      ).map((tone) => Notice(h, { tone, title: tone, body: "A message." }))
    ),
  busy: (h) =>
    Notice(h, {
      busy: true,
      title: "Checking status",
      body: "This takes a moment.",
    }),
  busyBodyWraps: (h) => Notice(h, { busy: true, body }),
  status: (h) =>
    Notice(h, {
      role: "status",
      tone: "warning",
      title: "Under review",
      body: "This takes up to 24 hours.",
    }),
  alert: (h) =>
    Notice(h, {
      role: "alert",
      tone: "warning",
      body: "Couldn't load more validators",
      actions: [Button(h, { size: "sm", label: "Try again" })],
    }),
});
