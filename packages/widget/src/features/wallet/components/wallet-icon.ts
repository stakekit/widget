import { Schema, Stream } from "effect";
import { Subscription, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { opaque } from "../../../shared/effect/held-schema.ts";
import { Avatar } from "../../../ui/index.ts";
import { resolveWalletIcon } from "../model/wallet-icon.ts";

const WalletIconSourceSchema = Schema.UndefinedOr(
  Schema.Union([
    Schema.String,
    opaque(
      "IconLoader",
      (value: unknown): value is () => Promise<string> =>
        typeof value === "function"
    ),
  ])
);

const WalletIconMessage = UiSchema.TaggedEnum({
  ResolvedIcon: { src: Schema.UndefinedOr(Schema.String) },
});

/**
 * A wallet's or chain's icon, which a host may give as a lazy loader: the
 * name's initials show while it loads, without one and when it fails. A
 * new source needs a new key.
 */
export const WalletIcon = Html.component({
  name: "WalletIcon",
  props: Schema.Struct({
    source: WalletIconSourceSchema,
    /** The wallet's or chain's name: the fallback's initials. */
    name: Schema.String,
    shape: Schema.Literals(["round", "square"]),
    size: Schema.Literals(["sm", "control"]),
  }),
  model: Schema.Struct({ src: Schema.UndefinedOr(Schema.String) }),
  message: WalletIconMessage,
}).make({
  init: ($) => ({
    src: typeof $.props.source === "string" ? $.props.source : undefined,
  }),
  update: ($, { src }) => $.evolve({ src }),
  subscriptions: ($) => [
    typeof $.props.source === "function" &&
      Subscription.make(
        "icon",
        Stream.fromEffect(resolveWalletIcon($.props.source)).pipe(
          Stream.map((src) => WalletIconMessage.ResolvedIcon({ src }))
        )
      ),
  ],
  view: (h, { src }) =>
    Avatar(h, {
      src,
      fallback: h.props.name,
      shape: h.props.shape,
      size: h.props.size,
    }),
});
