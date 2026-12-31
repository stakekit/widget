import { sampleCases } from "../case-samples.ts";
import { Logo, MorphoMark, Spot, Stack } from "../index.ts";

export const LogoCases = sampleCases("Logo", {
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Logo(h, { id: "sk-logo-sm", size: "sm" }),
      Logo(h, { id: "sk-logo-md", size: "md" }),
      Logo(h, { id: "sk-logo-lg", size: "lg", label: "StakeKit" })
    ),
});

export const MorphoMarkCases = sampleCases("MorphoMark", {
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      MorphoMark(h, { size: "sm" }),
      MorphoMark(h, { size: "md" }),
      MorphoMark(h, { size: "lg", label: "Morpho" })
    ),
});

const spotTones = ["neutral", "accent", "warning", "danger"] as const;

export const SpotCases = sampleCases("Spot", {
  medium: (h) =>
    Stack(h, { direction: "row", gap: 12 }).children(
      spotTones.map((tone) => Spot(h, { icon: "WalletIcon", tone }))
    ),
  large: (h) =>
    Stack(h, { direction: "row", gap: 12 }).children(
      spotTones.map((tone) =>
        Spot(h, { icon: "WarningIcon", tone, size: "lg" })
      )
    ),
});
