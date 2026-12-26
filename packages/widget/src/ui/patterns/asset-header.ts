import type { Html } from "effect/ui/html";

import { TokenAvatar } from "../components/avatar.ts";
import { Badge } from "../components/badge.ts";
import { Stack } from "../primitives/stack.ts";
import { Text } from "../primitives/text.ts";
import type { Tone } from "../tone.ts";
import type { TokenLogo } from "./token.ts";

/**
 * The head of a yield's or position's page: the token's logo with its network
 * badge, the name, and a line with the provider, facts and badges.
 */
export const AssetHeader = <M>(
  h: Html.H<M>,
  {
    title,
    as = "h2",
    token,
    provider,
    details = [],
    badges = [],
    density = "default",
  }: Readonly<{
    /** The yield's or position's name. */
    title: string;
    /** The heading level the page's outline needs. */
    as?: "h1" | "h2" | "h3";
    /** The token the yield or position holds, with its network badge. */
    token: TokenLogo;
    /** Who provides it, beside the provider's logo. */
    provider?:
      | Readonly<{
          /** The provider's name, for its logo's fallback initial. */
          name: string;
          /** The line naming it, such as "via Lido". */
          label: string;
          /** The provider's logo URL. */
          src?: string | undefined;
        }>
      | undefined;
    /** Facts after the provider, such as the network and the token symbol. */
    details?: ReadonlyArray<string>;
    /** Short statuses after the facts, such as "Auto-compounding". */
    badges?: ReadonlyArray<Readonly<{ label: string; tone?: Tone }>>;
    /**
     * `default` heads a details pane with a 48px logo and a title; `compact`
     * heads a position's page with a 40px logo and a heading, so the actions
     * under it stay in view.
     */
    density?: "default" | "compact";
  }>
) =>
  Stack(h, { direction: "row", align: "center", gap: 12 }).children(
    TokenAvatar(h, {
      ...token,
      key: "asset-token",
      size: density === "compact" ? "card" : "lg",
      decorative: true,
    }),
    Stack(h, { gap: density === "compact" ? 2 : 4, grow: true }).children(
      Text(h, {
        variant: density === "compact" ? "heading" : "title",
        as,
        truncate: true,
      }).children(title),
      (provider !== undefined || details.length > 0 || badges.length > 0) &&
        Stack(h, {
          direction: "row",
          align: "center",
          gap: 6,
          wrap: true,
        }).children(
          provider !== undefined &&
            Stack(h, { direction: "row", align: "center", gap: 4 }).children(
              TokenAvatar(h, {
                key: "asset-provider",
                size: "xs",
                name: provider.name,
                decorative: true,
                src: provider.src,
              }),
              Text(h, { variant: "caption", weight: "medium" }).children(
                provider.label
              )
            ),
          details.length > 0 &&
            Text(h, { variant: "caption", tone: "muted" }).children(
              (provider === undefined ? details : ["", ...details]).join(" · ")
            ),
          ...badges.map((badge) =>
            Badge(h, { label: badge.label, tone: badge.tone ?? "neutral" })
          )
        )
    )
  );
