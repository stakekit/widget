import * as stylex from "@stylexjs/stylex";
import { Effect, Schema } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { TokenAvatar } from "../components/avatar.ts";
import { Card } from "../components/card.ts";
import { type DetailItem, DetailRows } from "../components/detail-list.ts";
import { Divider } from "../components/divider.ts";
import { ExternalLink } from "../components/external-link.ts";
import { Notice } from "../components/notice.ts";
import { Icon } from "../primitives/icon.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { sx } from "../sx.ts";
import { borderWidth } from "../tokens/border.stylex.ts";
import { color } from "../tokens/color.stylex.ts";
import { keyframes } from "../tokens/keyframes.stylex.ts";
import { motion, motionTravel } from "../tokens/motion.stylex.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { avatarSize } from "../tokens/size.stylex.ts";
import type { TokenLogo } from "./token.ts";

// The mark grows in as the summary appears.
const scaleIn = stylex.keyframes({
  from: { opacity: 0, transform: motionTravel.markGrow },
  to: { opacity: 1, transform: "none" },
});

// Once the check has drawn, a success ring beats out from the mark and fades.
const successBeat = stylex.keyframes({
  from: { opacity: 0.6, transform: "none" },
  to: { opacity: 0, transform: motionTravel.beatOut },
});

/** Resolves only if the image at `src` fails to load. */
const ProbeImage = Mount.make(
  "ProbeImage",
  { args: { src: Schema.String } },
  (_node: Element, { src }) =>
    Effect.callback<null>((resume) => {
      const probe = new Image();
      probe.onerror = () => resume(Effect.succeed(null));
      probe.src = src;
      return Effect.sync(() => {
        probe.onerror = null;
      });
    })
);

const MarkMessage = UiSchema.TaggedEnum({
  FailedSource: { src: Schema.String },
});

/**
 * The first of `srcs` that loads: each source is probed in turn, and one
 * that fails to load gives way to the next. Headless: `CompleteSummary`
 * draws it. A component: it owns how many sources failed.
 */
const MarkSources = Html.component({
  name: "CompleteMark",
  props: Schema.Struct({ srcs: Schema.Array(Schema.String) }),
  model: Schema.Struct({ failed: Schema.Array(Schema.String) }),
  message: MarkMessage,
}).make({
  init: () => ({ failed: [] }),
  update: {
    FailedSource: ($, { src }) =>
      $.model.failed.includes(src)
        ? $.model
        : $.evolve({ failed: (failed) => [...failed, src] }),
  },
  parts: (p, { failed }) => {
    const src = p.props.srcs.find((candidate) => !failed.includes(candidate));
    return {
      /** The source shown, or `undefined` for the plain check. */
      src,
      probe: p.part("span", (b) =>
        src === undefined
          ? b
          : b.onMount(
              ProbeImage({ src }).pipe(
                Mount.map(() => MarkMessage.FailedSource({ src }))
              )
            )
      ),
    };
  },
});

/**
 * The art over a completed action's title: the logo of the token the action
 * was about, else the provider's, with a success check badge; without
 * either, or when both fail to load, a plain check.
 */
type CompleteMark = Readonly<{
  /** The token's symbol or name: the initial while a logo loads. */
  name: string;
  /** The token's logo URL, such as the asset a deposit put in. */
  tokenSrc?: string | undefined;
  /** The provider's logo URL, shown when the token's is missing or fails. */
  providerSrc?: string | undefined;
}>;

/** One sent transaction, linked on its block explorer. */
type CompleteTransaction = Readonly<{
  /** Unique within the action. */
  id: string;
  /** What the transaction did, such as "Approve" or "Stake". */
  label: string;
  href: string;
  /** The hash as the link shows it, such as shortened; unset, `viewLabel` shows. */
  hash?: string | undefined;
  /** Names the link, such as "View Stake transaction". */
  viewLabel: string;
}>;

/**
 * The position the action left, in a card under the title: what it now
 * holds and, for a deposit, what it is projected to earn.
 */
type CompletePosition<M> = Readonly<{
  /** Such as "Your position". */
  heading: string;
  /** What it holds, such as "1.5 ETH"; unset while it is not yet known. */
  value?: string | undefined;
  /** Under the value, such as its fiat value. */
  caption?: string | undefined;
  /**
   * What it is projected to earn, such as a year's rewards with their fiat
   * value: read in the success tone.
   */
  earnings?: DetailItem<M> | undefined;
}>;

/** The position card: what the position holds, then what it should earn. */
const positionCard = <M>(h: Html.H<M>, position: CompletePosition<M>) =>
  Card(h, { padding: 16, testId: "complete-position" }).children(
    Stack(h, { gap: 12 }).children(
      Stack(h, { gap: 4 }).children(
        Text(h, { variant: "overline", tone: "muted", as: "p" }).children(
          position.heading
        ),
        position.value !== undefined &&
          Text(h, { variant: "metric", as: "p", breakAnywhere: true }).children(
            position.value
          ),
        position.caption !== undefined &&
          Text(h, {
            as: "p",
            variant: "caption",
            tone: "muted",
            numeric: true,
          }).children(position.caption)
      ),
      position.earnings !== undefined &&
        position.value !== undefined &&
        Divider(h),
      position.earnings !== undefined &&
        DetailRows(h, { rows: [{ ...position.earnings, tone: "success" }] })
    )
  );

/**
 * The summary of a completed action: a success mark over what happened, the
 * position it left, what it did, what is left to do, and its transactions
 * as a compact list of explorer links. The hero is centred, the details
 * under it read from the start. The mark grows in, its check draws, and a
 * success ring beats out once, all at once under reduced motion.
 */
export const CompleteSummary = <M>(
  h: Html.H<M>,
  {
    title,
    as = "h2",
    mark,
    detail,
    provider,
    rows = [],
    position,
    sections = [],
    note,
    transactions,
  }: Readonly<{
    /** What happened, such as "Successfully staked 0.5 ETH". */
    title: string;
    as?: "h1" | "h2" | "h3";
    /** The art over the title; unset, a plain check. */
    mark?: CompleteMark | undefined;
    /** Under the title, such as "via Lido" or "Aave V3 · Ethereum". */
    detail?: string | undefined;
    /**
     * Who ran the action, such as the chosen validator (`square`): its logo
     * leads the `detail` line, as on Review and Steps.
     */
    provider?: TokenLogo | undefined;
    /** What the action did, such as what it returned and what it cost. */
    rows?: ReadonlyArray<DetailItem<M>>;
    /**
     * The position the action left, in a card first under the title; shown
     * once it has a value or earnings.
     */
    position?: CompletePosition<M> | undefined;
    /** Further rows under an overline, such as the position it left. */
    sections?: ReadonlyArray<
      Readonly<{ heading: string; rows: ReadonlyArray<DetailItem<M>> }>
    >;
    /**
     * What the user still has to do, such as withdrawing unstaked funds once
     * they unlock.
     */
    note?: string | undefined;
    transactions?:
      | Readonly<{
          /** Names the list, such as "Transactions". */
          heading: string;
          /** Names each link's new-tab icon. */
          newTabLabel: string;
          items: ReadonlyArray<CompleteTransaction>;
          /** Sent as a transaction's link opens, such as to record the visit. */
          onOpen?: NoInfer<M> | undefined;
        }>
      | undefined;
  }>
) => {
  // A provider logo that is the token's own adds nothing once that fails.
  const markSrcs = [
    ...(mark?.tokenSrc ? [mark.tokenSrc] : []),
    ...(mark?.providerSrc && mark.providerSrc !== mark.tokenSrc
      ? [mark.providerSrc]
      : []),
  ];
  const shownPosition =
    position?.value !== undefined || position?.earnings !== undefined
      ? position
      : undefined;
  const transactionsId = "complete-transactions";

  return Stack(h, { gap: 20 }).children(
    Stack(h, { align: "center", gap: 8 }).children(
      h.span
        .attrs({ "aria-hidden": "true", "data-testid": "complete-mark" })
        .pipe(sx(styles.mark))
        .children(
          h.span
            .attr("data-testid", "complete-mark-beat")
            .pipe(sx(styles.beat)),
          MarkSources(h, {
            // New sources start the probe over from the first.
            key: markSrcs.join(" "),
            props: { srcs: markSrcs },
            view: (completeMark) =>
              completeMark.src === undefined
                ? h.span
                    .pipe(sx(styles.check))
                    .children(
                      h.span
                        .pipe(sx(styles.drawCheck))
                        .children(Icon(h, { name: "CheckIcon", size: "xl" }))
                    )
                : completeMark.probe(h.span.key(completeMark.src)).children(
                    TokenAvatar(h, {
                      key: "complete-mark",
                      src: completeMark.src,
                      name: mark?.name ?? "",
                      decorative: true,
                      size: "hero",
                      success: true,
                    })
                  ),
          })
        ),
      Text(h, {
        variant: "title",
        as,
        align: "center",
        breakAnywhere: true,
      }).children(title),
      detail !== undefined &&
        Stack(h, {
          direction: "row",
          align: "center",
          justify: "center",
          gap: 6,
        }).children(
          provider !== undefined &&
            TokenAvatar(h, {
              ...provider,
              key: "complete-provider",
              size: "sm",
              decorative: true,
            }),
          Text(h, { as: "p", tone: "muted", align: "center" }).children(detail)
        )
    ),
    shownPosition !== undefined && positionCard(h, shownPosition),
    rows.length > 0 && DetailRows(h, { rows }),
    ...sections
      .filter((section) => section.rows.length > 0)
      .map((section) =>
        Stack(h, { gap: 8 })
          .key(section.heading)
          .children(
            Text(h, { variant: "overline", tone: "muted", as: "p" }).children(
              section.heading
            ),
            DetailRows(h, { rows: section.rows })
          )
      ),
    note !== undefined && Notice(h, { tone: "info", body: note }),
    transactions !== undefined &&
      transactions.items.length > 0 &&
      Card(h, { padding: 16 }).children(
        Stack(h, { gap: 12 }).children(
          Text(h, { variant: "overline", tone: "muted", as: "p" })
            .attr("id", transactionsId)
            .children(transactions.heading),
          Stack(h, { as: "ul", gap: 12 })
            .attr("aria-labelledby", transactionsId)
            .children(
              ...transactions.items.map((transaction) =>
                Stack(h, {
                  as: "li",
                  direction: "row",
                  align: "center",
                  justify: "between",
                  gap: 12,
                })
                  .key(transaction.id)
                  .children(
                    Stack(h, {
                      direction: "row",
                      align: "center",
                      gap: 8,
                    }).children(
                      Icon(h, {
                        name: "CheckCircleIcon",
                        size: "sm",
                        tone: "success",
                      }),
                      Text(h).children(transaction.label)
                    ),
                    Text(h, { variant: "caption", numeric: true }).children(
                      ExternalLink(h, {
                        href: transaction.href,
                        newTabLabel: transactions.newTabLabel,
                        onPress: transactions.onOpen,
                        label:
                          transaction.hash === undefined
                            ? transaction.viewLabel
                            : [
                                VisuallyHidden(h).children(
                                  `${transaction.viewLabel}, `
                                ),
                                transaction.hash,
                              ],
                      })
                    )
                  )
              )
            )
        )
      )
  );
};

const styles = stylex.create({
  mark: {
    animationDuration: motion.slow,
    animationFillMode: "both",
    animationName: scaleIn,
    animationTimingFunction: motion.easing,
    display: "inline-flex",
    position: "relative",
  },
  // A success ring beats out once the check has drawn, then fades away;
  // under reduced motion it ends at once, never seen.
  beat: {
    inset: 0,
    borderColor: color.success,
    borderRadius: radius.pill,
    borderStyle: "solid",
    borderWidth: borderWidth.medium,
    animationDelay: motion.beatDelay,
    animationDuration: motion.slow,
    animationFillMode: "both",
    animationName: successBeat,
    animationTimingFunction: motion.easing,
    boxSizing: "border-box",
    pointerEvents: "none",
    position: "absolute",
  },
  // The success tint behind a success-colored check, never white on a fill.
  check: {
    borderRadius: radius.pill,
    alignItems: "center",
    backgroundColor: color.successSoft,
    color: color.success,
    display: "inline-flex",
    flexShrink: 0,
    justifyContent: "center",
    height: avatarSize.hero,
    width: avatarSize.hero,
  },
  // The check draws once the mark has grown most of the way in.
  drawCheck: {
    animationDelay: motion.base,
    animationDuration: motion.slow,
    animationFillMode: "both",
    animationName: keyframes.drawIn,
    animationTimingFunction: motion.easing,
    display: "flex",
  },
});
