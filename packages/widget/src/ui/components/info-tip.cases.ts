import { InfoTip, Stack, Text } from "../index.ts";
import {
  PopupCaseMessage,
  type PopupSample,
  popupCases,
} from "../overlays/popup-cases.ts";

const onOpenChange = (open: boolean) => PopupCaseMessage.ChangedOpen({ open });

const rewardRate: PopupSample = (h, { open, pressed }) =>
  Stack(h, { direction: "row", gap: 4, align: "center" }).children(
    Text(h).children("Reward rate"),
    InfoTip(h, {
      label: "About the reward rate",
      content: "The yearly rate, compounded as rewards are restaked.",
      open,
      onOpenChange,
    }),
    Text(h, { tone: "muted" })
      .attr("data-testid", "pressed")
      .children(pressed.join(", "))
  );

const withAction: PopupSample = (h, { open, pressed }) =>
  Stack(h, { direction: "row", gap: 4, align: "center" }).children(
    Text(h).children("Risk rating"),
    InfoTip(h, {
      label: "About the risk rating",
      content: "Rated from audits, track record and liquidity.",
      open,
      onOpenChange,
      side: "bottom",
      action: {
        label: "Methodology",
        onPress: PopupCaseMessage.Pressed({ action: "methodology" }),
      },
    }),
    Text(h, { tone: "muted" })
      .attr("data-testid", "pressed")
      .children(pressed.join(", "))
  );

export const InfoTipCases = popupCases("InfoTip", {
  closed: { view: rewardRate },
  open: { open: true, view: rewardRate },
  withAction: { open: true, view: withAction },
});
