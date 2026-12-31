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

/** Each section's heading sits one level under the summary's. */
const subheading = { h1: "h2", h2: "h3", h3: "h4" } as const;

type ReviewSection<M> = Readonly<{
  heading: string;
  rows: ReadonlyArray<DetailItem<M>>;
}>;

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
    destinationLoading,
    provider,
    token,
    facts = [],
    impact,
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
    /** Reserve the provider and name line until the destination is known. */
    destinationLoading?: boolean | undefined;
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
    /** What changes in the position if the action succeeds. */
    impact?: ReviewSection<M> | undefined;
    /**
     * The fees, under their heading; `loading` shows placeholders for all of
     * them, before even their labels are known.
     */
    fees?:
      | (ReviewSection<M> & Readonly<{ loading?: boolean | undefined }>)
      | undefined;
  }>
) => {
  const section = ({ heading, rows }: ReviewSection<M>, loading = false) =>
    Stack(h, { gap: 12 })
      .attr(
        "aria-busy",
        loading || rows.some((row) => row.loading) ? "true" : undefined
      )
      .children(
        Text(h, { variant: "heading", as: subheading[as] }).children(heading),
        loading
          ? Stack(h, { gap: 12 }).children(
              Skeleton(h, { shape: "line", width: "full" }),
              Skeleton(h, { shape: "line", width: "half" })
            )
          : DetailRows(h, { rows })
      );

  return Stack(h, { gap: 16 }).children(
    Stack(h, { gap: 8 }).children(
      Text(h, { variant: "title", as }).children(title),
      Stack(h, { direction: "row", align: "center", gap: 12 }).children(
        token !== undefined &&
          TokenAvatar(h, { ...token, key: "review-token", size: "card" }),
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
      (destination !== undefined || destinationLoading) &&
        Stack(h, { direction: "row", align: "center", gap: 6 })
          .attr("aria-busy", destination === undefined ? "true" : undefined)
          .children(
            destination === undefined
              ? Skeleton(h, { shape: "circle", size: "sm" })
              : provider !== undefined &&
                  TokenAvatar(h, {
                    ...provider,
                    key: "review-provider",
                    size: "sm",
                    decorative: true,
                  }),
            destination === undefined
              ? Skeleton(h, { shape: "line", width: "half" })
              : Text(h, { as: "p", tone: "muted" }).children(destination)
          )
    ),
    facts.length > 0 &&
      DetailRows(h, { rows: facts }).attr(
        "aria-busy",
        facts.some((row) => row.loading) ? "true" : undefined
      ),
    impact !== undefined && Divider(h),
    impact !== undefined && section(impact),
    fees !== undefined && Divider(h),
    fees !== undefined && section(fees, fees.loading)
  );
};

const styles = stylex.create({
  // Display figures are about 20px wide; 18 decimals outrun a 400px frame.
  // Beside the avatar, the amount takes the rest of the row and may shrink.
  amount: { flexGrow: 1, overflowWrap: "anywhere", minWidth: 0 },
});
