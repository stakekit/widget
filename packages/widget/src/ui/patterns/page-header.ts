import type { Html } from "effect/ui/html";

import { IconButton } from "../components/icon-button.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";

/**
 * The top of a page: a back button, and the breadcrumb from the parent page
 * to this one as the page's heading.
 */
export const PageHeader = <M>(
  h: Html.H<M>,
  {
    title,
    parent,
    back,
    as = "h2",
  }: Readonly<{
    /** The page's name; unset while it loads, the header shows only the trail. */
    title?: string | undefined;
    /**
     * The page above this one, as the breadcrumb's root, such as "Positions".
     * The title then follows it after a slash.
     */
    parent?: string | undefined;
    /** The back button, which returns to the previous page. */
    back?:
      | Readonly<{
          /** The button's accessible name, such as "Back". */
          label: string;
          onPress: NoInfer<M>;
          /** Renders as the back button's `data-testid`. */
          testId?: string | undefined;
        }>
      | undefined;
    /** The heading level the page's outline needs. */
    as?: "h1" | "h2" | "h3";
  }>
) =>
  Stack(h, { direction: "row", align: "center", gap: 8 }).children(
    back !== undefined &&
      IconButton(h, {
        icon: "CaretLeftIcon",
        label: back.label,
        size: "sm",
        onPress: back.onPress,
        testId: back.testId,
      }),
    (parent !== undefined || title !== undefined) &&
      Stack(h, { grow: true }).children(
        Text(h, { variant: "heading", as, truncate: true }).children(
          parent ?? title,
          parent !== undefined &&
            title !== undefined &&
            Text(h, {
              variant: "heading",
              as: "span",
              tone: "muted",
              weight: "regular",
            }).children(` / ${title}`)
        )
      )
  );
