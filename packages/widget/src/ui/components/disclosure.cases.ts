import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { tokenLogo } from "../case-images.ts";
import { controlledCases } from "../case-samples.ts";
import { Avatar, Badge, DetailList, DetailRow, Disclosure } from "../index.ts";

const details = <M>(h: Html.H<M>) =>
  DetailList(h).children(
    DetailRow(h, { label: "Commission", value: "5%" }),
    DetailRow(h, { label: "Uptime", value: "99.9%" })
  );

export const DisclosureCases = controlledCases("Disclosure", Schema.Boolean, {
  closed: {
    initial: false,
    view: (h, open, set) =>
      Disclosure(h, {
        title: "More details",
        open,
        onOpenChange: set,
        content: details(h),
      }),
  },
  open: {
    initial: true,
    view: (h, open, set) =>
      Disclosure(h, {
        title: "More details",
        open,
        onOpenChange: set,
        content: details(h),
      }),
  },
  withLeadingAndBadges: {
    initial: false,
    view: (h, open, set) =>
      Disclosure(h, {
        title: "Lido",
        open,
        onOpenChange: set,
        leading: Avatar(h, { src: tokenLogo, size: "sm" }),
        badges: [Badge(h, { tone: "success", label: "Active" })],
        content: details(h),
      }),
  },
  framed: {
    initial: true,
    view: (h, open, set) =>
      Disclosure(h, {
        title: "Position details",
        open,
        onOpenChange: set,
        framed: true,
        content: details(h),
      }),
  },
});
