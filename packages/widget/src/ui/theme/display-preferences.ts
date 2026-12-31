import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

const DisplayPreferencesModel = Schema.Struct({
  /** The operating system's color scheme; light until it is known. */
  colorScheme: Schema.Literals(["light", "dark"]),
  /** Whether the operating system asks for reduced motion. */
  reducedMotion: Schema.Boolean,
});

const DisplayPreferencesMessage = UiSchema.TaggedEnum({
  ChangedDarkScheme: { dark: Schema.Boolean },
  ChangedReducedMotion: { reduced: Schema.Boolean },
});

/**
 * The operating system's display preferences, live (spec §6): its color
 * scheme, which a host's `system` color scheme follows, and reduced motion,
 * which parts that animate from script read (CSS motion reads the media
 * query itself). A hosted provider: the root lists it with
 * `Component.provide` and readers declare it in `reads`.
 */
export const DisplayPreferences = Component.define({
  name: "DisplayPreferences",
  model: DisplayPreferencesModel,
  message: DisplayPreferencesMessage,
  shares: { value: ({ model }) => model },
}).make({
  init: () => ({ colorScheme: "light", reducedMotion: false }),
  update: {
    ChangedDarkScheme: ($, { dark }) =>
      $.evolve({ colorScheme: dark ? "dark" : "light" }),
    ChangedReducedMotion: ($, { reduced }) =>
      $.evolve({ reducedMotion: reduced }),
  },
  subscriptions: () => [
    HtmlSubscription.onMediaQuery("(prefers-color-scheme: dark)", (dark) =>
      DisplayPreferencesMessage.ChangedDarkScheme({ dark })
    ),
    HtmlSubscription.onMediaQuery(
      "(prefers-reduced-motion: reduce)",
      (reduced) => DisplayPreferencesMessage.ChangedReducedMotion({ reduced })
    ),
  ],
});
