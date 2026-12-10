import * as stylex from "@stylexjs/stylex";
import type { Html } from "effect/ui/html";

import { TokenAvatar } from "../components/avatar.ts";
import { type DetailItem, DetailRows } from "../components/detail-list.ts";
import { Divider } from "../components/divider.ts";
import { Skeleton } from "../components/skeleton.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { sx } from "../sx.ts";
import type { TokenLogo } from "./token.ts";

/** The fees' heading sits one level under the summary's. */
const subheading = { h1: "h2", h2: "h3", h3: "h4" } as const;

/**
 * The summary of a review page: the action, then the amount with its token
 * and fiat value and where it goes, its facts, and its fees.
 */
export const ReviewSummary = <M>(
  h: Html.H<M>,
  {
    title,
    as = "h2",
    amount,
    amountFiat,
    destination,
    provider,
    token,
    facts = [],
    fees,
  }: Readonly<{
    /** What is being reviewed, such as "Stake". */
    title: string;
    /** The heading level the page's outline needs. */
    as?: "h1" | "h2" | "h3";
    /**
     * The formatted amount with its symbol, such as "1.5 ETH". A long one,
     * such as a full-precision amount, wraps anywhere rather than overflow.
     */
    amount: string;
    /** The amount's fiat value, such as "$2.42", under it. */
    amountFiat?: string | undefined;
    /** Where the amount goes, such as "Lido Staked ETH via Lido". */
    destination?: string | undefined;
    /**
     * Who runs the action, such as the chosen validator (`square`): its logo
     * leads the destination line.
     */
    provider?: TokenLogo | undefined;
    /** The token's logo, at the start of the amount. */
    token?: TokenLogo | undefined;
    /**
     * Facts under the amount, such as the reward rate, what the action
     * returns, or how many signatures it takes.
     */
    facts?: ReadonlyArray<DetailItem<M>>;
    /**
     * The fees, under their heading; `loading` shows placeholders for all of
     * them, before even their labels are known.
     */
    fees?:
      | Readonly<{
          heading: string;
          rows: ReadonlyArray<DetailItem<M>>;
          loading?: boolean | undefined;
        }>
      | undefined;
  }>
) => {
  const feesBusy =
    fees !== undefined &&
    (fees.loading === true || fees.rows.some((row) => row.loading === true));

  return Stack(h, { gap: 16 }).children(
    Stack(h, { gap: 8 }).children(
      Text(h, { variant: "title", as }).children(title),
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        token !== undefined && TokenAvatar(h, { ...token, size: "card" }),
        h.div
          .pipe(sx(styles.amount))
          .children(
            Text(h, { variant: "display", as: "p" }).children(amount),
            amountFiat !== undefined &&
              Text(h, { as: "p", tone: "muted", numeric: true }).children(
                amountFiat
              )
          )
      ),
      destination !== undefined &&
        Stack(h, { direction: "row", align: "center", gap: 6 }).children(
          provider !== undefined &&
            TokenAvatar(h, { ...provider, size: "sm", decorative: true }),
          Text(h, { as: "p", tone: "muted" }).children(destination)
        )
    ),
    facts.length > 0 && DetailRows(h, { rows: facts }),
    fees !== undefined && Divider(h),
    fees !== undefined &&
      Stack(h, { gap: 12 })
        .attr("aria-busy", feesBusy ? "true" : undefined)
        .children(
          Text(h, { variant: "heading", as: subheading[as] }).children(
            fees.heading
          ),
          fees.loading === true
            ? Stack(h, { gap: 12 }).children(
                Skeleton(h, { shape: "line", width: "full" }),
                Skeleton(h, { shape: "line", width: "half" })
              )
            : DetailRows(h, { rows: fees.rows })
        )
  );
};

const styles = stylex.create({
  // Display figures are about 20px wide; 18 decimals outrun a 400px frame.
  // Beside the avatar, the amount takes the rest of the row and may shrink.
  amount: { flexGrow: 1, overflowWrap: "anywhere", minWidth: 0 },
});
