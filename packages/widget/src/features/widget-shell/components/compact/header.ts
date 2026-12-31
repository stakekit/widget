import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { Translator } from "../../../../services/translation/widget-translation.ts";
import { Box, Grid, IconButton, Stack } from "../../../../ui/index.ts";

/**
 * The Compact Layout's header row: the back button at its start, the wallet
 * controls centred and the disconnect button at its end. With none of them
 * to show, such as before a wallet connects on a tab page, it leaves no band.
 *
 * The Layout fills `wallet` (the wallet Feature's network and account
 * pills, unless the Host Profile `hidesHeaderWalletControl`) and
 * `disconnect`. Marked `data-testid="header"`.
 */
export const CompactHeader = <M, RW = never, RD = never>(
  h: Html.H<M>,
  {
    translator: { t },
    onBack,
    wallet,
    disconnect,
  }: Readonly<{
    translator: Translator;
    /** Shown off the tab pages; sent by the back button. */
    onBack: NoInfer<M> | undefined;
    wallet?: View.Input<M, RW>;
    disconnect?: View.Input<M, RD>;
  }>
) => {
  const hasWallet = wallet !== undefined && wallet !== null && wallet !== false;
  const hasDisconnect =
    disconnect !== undefined && disconnect !== null && disconnect !== false;
  if (onBack === undefined && !hasWallet && !hasDisconnect) return undefined;
  // The wallet controls stay centred in the frame whatever the flanks hold.
  return Grid(h, { columns: "flanked", align: "center", gap: 8 })
    .attr("data-testid", "header")
    .children(
      Stack(h, { direction: "row", justify: "start" }).children(
        onBack !== undefined &&
          IconButton(h, {
            icon: "CaretLeftIcon",
            label: t("shared.back"),
            onPress: onBack,
          })
      ),
      hasWallet
        ? Stack(h, { direction: "row", align: "center", gap: 8 }).children(
            wallet
          )
        : Box(h),
      Stack(h, { direction: "row", justify: "end" }).children(disconnect)
    );
};
