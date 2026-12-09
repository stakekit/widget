import * as stylex from "@stylexjs/stylex";
import type { Renderer, View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Collapsible } from "effect/ui/kit";

import { Icon } from "../primitives/icon.ts";
import { sx } from "../sx.ts";
import { radius } from "../tokens/radius.stylex.ts";
import { space } from "../tokens/space.stylex.ts";
import { Card } from "./card.ts";
import { disclosureStyles } from "./disclosure-styles.ts";
import { focusRingStyles } from "./focus-ring.ts";

const enteringOrLeaving = ":is([data-starting-style], [data-ending-style])";

/**
 * A section that shows or hides its content, such as more details, on kit
 * `Collapsible`: the caller keeps `open` and stores what `onOpenChange`
 * sends. The trigger is a button whose expanded state says whether it is
 * open; it may lead with an avatar and carry badges after its title.
 * `framed`, it is a filled card whose trigger is the card's header. To
 * reveal the section from elsewhere, the owner opens it and runs
 * `HtmlCommand.scrollIntoView` and `HtmlCommand.focus` on `triggerRef`.
 */
export const Disclosure = <M>(
  h: Html.H<M>,
  {
    key = "disclosure",
    title,
    content,
    open,
    onOpenChange,
    leading,
    badges,
    framed = false,
    testId,
    triggerRef,
  }: Readonly<{
    /** Tells sibling sections apart under one parent. */
    key?: string;
    /** The trigger's text; it names the content it shows. */
    title: string;
    content: View.Input<M>;
    open: boolean;
    onOpenChange: (open: boolean) => M;
    /** An avatar before the title, such as the provider's logo. */
    leading?: View.Input<M>;
    /** Badges or a decorative icon after the title, such as a status. */
    badges?: ReadonlyArray<View.Input<M>> | undefined;
    /**
     * Sets the section on a filled card of its own, its title and content at
     * the card's inset, as a section of a page made of cards, such as a
     * position's details beside its summary.
     */
    framed?: boolean;
    /** Renders as the trigger's `data-testid`. */
    testId?: string | undefined;
    /** The trigger, for an owner that reveals the section. */
    triggerRef?: Renderer.Ref<HTMLButtonElement> | undefined;
  }>
) => {
  const trigger = h.button.attr("data-testid", testId);
  const section = Collapsible(h, {
    key,
    props: { open },
    onEmit: {
      Toggled: ({ open: next }) => onOpenChange(next),
      Settled: () => undefined,
    },
    view: (collapsible) =>
      collapsible.root(h.div).children(
        // Full width, in a container that may scroll: the ring draws inside.
        collapsible
          .trigger(triggerRef === undefined ? trigger : trigger.ref(triggerRef))
          .pipe(
            sx([
              disclosureStyles.trigger,
              framed && framedStyles.trigger,
              focusRingStyles.visible,
              focusRingStyles.inset,
            ])
          )
          .children(
            leading === undefined && badges === undefined
              ? title
              : h.span
                  .pipe(sx(styles.title))
                  .children(leading, h.span.children(title), ...(badges ?? [])),
            h.span
              .pipe(sx(disclosureStyles.caret))
              .children(Icon(h, { name: "CaretDownIcon", size: "sm" }))
          ),
        collapsible
          .panel(h.div)
          ?.pipe(sx([disclosureStyles.panel, styles.panel]))
          .children(
            h.div
              .pipe(
                sx([disclosureStyles.content, framed && framedStyles.content])
              )
              .children(content)
          )
      ),
  });
  // The card pads nothing itself: the trigger spans it to its edges, so the
  // whole header toggles, and its ring follows the card's corners.
  return framed ? Card(h, { padding: 0 }).children(section) : section;
};

const styles = stylex.create({
  title: {
    gap: space[8],
    alignItems: "center",
    display: "flex",
    minWidth: 0,
  },
  panel: {
    height: {
      default: "var(--collapsible-panel-height)",
      [enteringOrLeaving]: 0,
    },
  },
});

// At the card's inset (`Card`'s default padding), the title lines up with
// the label of a card beside it. The content keeps 4px above it so a focus
// ring on its first control stays clear of the panel's clipped edge.
const framedStyles = stylex.create({
  trigger: {
    borderRadius: radius.card,
    paddingBlock: space[16],
    paddingInline: space[16],
  },
  content: {
    paddingInline: space[16],
    paddingBottom: space[16],
    paddingTop: space[4],
  },
});
