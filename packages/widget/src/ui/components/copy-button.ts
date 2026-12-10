import { Duration, Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { VisuallyHidden } from "../primitives/visually-hidden.ts";
import { IconButton } from "./icon-button.ts";

/** How long the button shows that it copied. */
const copiedFor = Duration.millis(1500);

const CopyMessage = UiSchema.TaggedEnum({
  Pressed: {},
  Copied: {},
  FailedCopy: {},
  Expired: { shown: Schema.Number },
});

// The write runs as the body starts, inside the click's listener, while the
// press still has user activation.
const WriteClipboard = Command.make(
  "WriteClipboard",
  { args: { value: Schema.String } },
  ({ value }) =>
    Effect.tryPromise(() => navigator.clipboard.writeText(value)).pipe(
      Effect.match({
        onSuccess: () => CopyMessage.Copied(),
        onFailure: () => CopyMessage.FailedCopy(),
      })
    )
);

const ExpireCopied = Command.make(
  "ExpireCopied",
  { args: { shown: Schema.Number } },
  ({ shown }) =>
    Effect.sleep(copiedFor).pipe(Effect.as(CopyMessage.Expired({ shown })))
);

/**
 * An icon button that copies `value` to the clipboard, shows a check for a
 * moment and announces `copiedLabel`. Copying again while it shows the
 * check restarts the moment and announces again. A component: it owns the
 * moment it shows the check.
 */
export const CopyButton = Html.component({
  name: "CopyButton",
  props: Schema.Struct({
    /** What is copied, in full. */
    value: Schema.String,
    /** The button's accessible name, such as "Copy address". */
    label: Schema.String,
    /** Announced once copied, such as "Copied". */
    copiedLabel: Schema.String,
    size: Schema.optional(Schema.Literals(["xs", "sm"])),
    /**
     * Unset, a tab stop. `false` leaves it to the pointer and to focus moved
     * there, as in a list whose rows' buttons are one tab stop.
     */
    tabbable: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    /** Successful copies so far. */
    copies: Schema.Number,
    /** The copy being shown, numbered from 1; 0 while none is. */
    shown: Schema.Number,
  }),
  message: CopyMessage,
}).make({
  init: () => ({ copies: 0, shown: 0 }),
  update: {
    Pressed: ($) => $.run(WriteClipboard.make({ value: $.props.value })),
    Copied: ($) => {
      const shown = $.model.copies + 1;
      return $.evolve({ copies: shown, shown }).run(
        ExpireCopied.make({ shown })
      );
    },
    FailedCopy: ($) => $.evolve({ shown: 0 }),
    Expired: ($, { shown }) =>
      shown === $.model.shown ? $.evolve({ shown: 0 }) : $.model,
  },
  view: (h, { shown }) => {
    const { value: _, label, copiedLabel, size = "xs", tabbable } = h.props;
    // A repeated copy alternates a trailing no-break space, so the status
    // text changes and assistive technology announces it again.
    const announcement =
      shown === 0 ? "" : `${copiedLabel}${shown % 2 === 1 ? "" : "\u00A0"}`;
    return h.span.children(
      IconButton(h, {
        icon: shown === 0 ? "CopyIcon" : "CheckIcon",
        label,
        size,
        onPress: CopyMessage.Pressed(),
      }).attr("tabindex", tabbable === false ? "-1" : undefined),
      VisuallyHidden(h, { role: "status" }).children(announcement)
    );
  },
});
