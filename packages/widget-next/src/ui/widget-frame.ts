import * as stylex from "@stylexjs/stylex";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { sx } from "./sx.ts";
import { color } from "./tokens/color.stylex.ts";
import { elevation } from "./tokens/elevation.stylex.ts";
import { radius } from "./tokens/radius.stylex.ts";
import { space } from "./tokens/space.stylex.ts";
import {
  fontSize,
  fontWeight,
  lineHeight,
} from "./tokens/typography.stylex.ts";

const styles = stylex.create({
  frame: {
    padding: space[16],
    borderRadius: radius.shell,
    gap: space[12],
    backgroundColor: color.background,
    boxShadow: elevation.shell,
    display: "flex",
    flexDirection: "column",
  },
  title: {
    margin: space[0],
    fontSize: fontSize.heading,
    fontWeight: fontWeight.semibold,
    lineHeight: lineHeight.heading,
  },
  description: {
    margin: space[0],
    color: color.textMuted,
  },
});

/**
 * The widget's frame, the host's only styling hook (`::part(frame)`, spec
 * §2). A placeholder for the `WidgetFrame` component that animates its
 * height (15).
 */
export const WidgetFrame = <M>(
  h: Html.H<M>,
  options: { readonly layout: string | undefined }
) =>
  h.div
    .attr("part", "frame")
    .attr("data-layout", options.layout)
    .pipe(sx(styles.frame));

/** A host slot: host content projected into the shadow tree, or `fallback`. */
export const HostSlot = <M, C extends View.Children<M> = []>(
  h: Html.H<M>,
  options: { readonly name: "chain-picker" | "footer"; readonly fallback?: C }
) => h.slot.attr("name", options.name).children(options.fallback ?? []);

/**
 * A notice in place of the widget's pages: a title, what it means and, when
 * trying again may help, an action.
 */
export const WidgetNotice = <M>(
  h: Html.H<M>,
  options: {
    readonly testId: string;
    readonly title: string;
    readonly description: string;
    readonly action?: { readonly label: string; readonly onPress: NoInfer<M> };
  }
) =>
  h.div
    .attr("role", "alert")
    .attr("data-testid", options.testId)
    .children(
      h.p.pipe(sx(styles.title)).children(options.title),
      h.p.pipe(sx(styles.description)).children(options.description),
      options.action &&
        h.button
          .attr("type", "button")
          .on("click", options.action.onPress)
          .children(options.action.label)
    );

/**
 * Where a Layout shows its current page, named by the page key that keeps
 * one page mounted across its routes. Empty until the Features fill the
 * Layouts' route tables.
 */
export const PageOutlet = <M>(
  h: Html.H<M>,
  options: { readonly page: string }
) => h.div.attr("data-page", options.page);
