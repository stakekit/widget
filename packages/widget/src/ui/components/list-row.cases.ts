import { Schema } from "effect";
import type { Html } from "effect/ui/html";

import { tokenLogo } from "../case-images.ts";
import {
  controlledCases,
  InSurfaceStyle,
  sampleCases,
} from "../case-samples.ts";
import { Badge, ListGroup, ListRow, Stack, TokenAvatar } from "../index.ts";

const content = <M>(h: Html.H<M>, title = "Ethereum") =>
  ({
    leading: TokenAvatar(h, { key: title, src: tokenLogo, name: "ETH" }),
    title,
    subtitle: "Lido",
    value: "1.2345 ETH",
    subvalue: "$4,012.33",
  }) as const;

const tokens = ["Ethereum", "Solana", "Polygon"] as const;

export const ListRowCases = {
  ...sampleCases("ListRow", {
    static: (h) => ListRow(h, content(h)),
    highlighted: (h) => ListRow(h, { ...content(h), highlight: "eth li" }),
    withBadges: (h) =>
      ListRow(h, {
        ...content(h),
        badges: [Badge(h, { tone: "accent", label: "Preferred" })],
      }),
    titleOnly: (h) => ListRow(h, { title: "Ethereum" }),
    link: (h) => ListRow(h, { ...content(h), link: { href: "#position" } }),
    linkOutlined: (h) =>
      InSurfaceStyle(h, "outlined").children(
        ListRow(h, {
          ...content(h),
          link: { href: "#position" },
          testId: "row",
        })
      ),
    linkElevated: (h) =>
      InSurfaceStyle(h, "elevated").children(
        ListRow(h, { ...content(h), link: { href: "#position" } })
      ),
    newTabLink: (h) =>
      ListRow(h, {
        ...content(h),
        link: { href: "https://yield.xyz", newTab: true },
      }),
    withFigure: (h) =>
      ListRow(h, {
        ...content(h),
        figure: { text: "4.21%", tone: "success" },
      }),
    withMutedFigure: (h) =>
      ListRow(h, { ...content(h), figure: { text: "—", tone: "muted" } }),
    figureFromSm: (h) =>
      ListRow(h, { ...content(h), figure: { text: "4.21%", from: "sm" } }),
    group: (h) =>
      ListGroup(h, {
        label: "Positions",
        rows: tokens.map((title) => content(h, title)),
      }),
    withDetails: (h) =>
      ListRow(h, {
        ...content(h),
        details: [
          { label: "Commission", value: "5%" },
          {
            label: "Address",
            value: "0x1f98…F984",
            copy: {
              value: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
              label: "Copy address",
              copiedLabel: "Copied",
            },
          },
        ],
      }),
    busy: (h) => ListRow(h, { ...content(h), busy: true }),
    longTitleAndValue: (h) =>
      ListRow(h, {
        ...content(h),
        title: "A provider with a remarkably long name that has to truncate",
        value: "1,234,567.123456 ETH",
      }),
    withStatus: (h) =>
      ListRow(h, {
        ...content(h),
        status: {
          text: "Action required",
          tone: "warning",
          icon: "WarningIcon",
        },
      }),
    statusTones: (h) =>
      Stack(h, { gap: 8 }).children(
        ...(["neutral", "success", "warning", "danger", "info"] as const).map(
          (tone) =>
            ListRow(h, {
              ...content(h, tone),
              status: { text: `Status ${tone}`, tone },
            })
        )
      ),
    condensed: (h) =>
      ListGroup(h, {
        label: "Networks",
        density: "condensed",
        rows: tokens.map((title) => ({
          title,
          leading: content(h, title).leading,
        })),
      }),
    flat: (h) => ListRow(h, { ...content(h), variant: "flat" }),
    valueStruck: (h) =>
      ListRow(h, { ...content(h), valueStruck: true, subvalue: "Failed" }),
    trailing: (h) =>
      ListRow(h, {
        title: "MetaMask",
        trailing: Badge(h, { tone: "accent", label: "Install" }),
      }),
    withNote: (h) =>
      ListRow(h, {
        ...content(h),
        note: { text: "This position cannot be exited yet.", tone: "danger" },
      }),
    withWarningNote: (h) =>
      ListRow(h, {
        ...content(h),
        note: { text: "Rewards are paused.", tone: "warning" },
      }),
  }),
  ...controlledCases("ListRow", Schema.Boolean, {
    selectable: {
      initial: false,
      view: (h, selected, set) =>
        ListRow(h, { ...content(h), selected, onPress: set(!selected) }),
    },
    disabled: {
      initial: false,
      view: (h, selected, set) =>
        ListRow(h, {
          ...content(h),
          selected,
          disabled: true,
          onPress: set(!selected),
        }),
    },
    checkable: {
      initial: false,
      view: (h, selected, set) =>
        ListRow(h, {
          ...content(h),
          selected,
          check: true,
          onPress: set(!selected),
        }),
    },
  }),
  ...controlledCases("ListRow", Schema.String, {
    options: {
      initial: "Solana",
      view: (h, chosen, set) =>
        h.div.attrs({ role: "listbox", "aria-label": "Tokens" }).children(
          ...tokens.map((title, index) =>
            ListRow(h, {
              ...content(h, title),
              option: {
                id: `token-${index}`,
                selected: chosen === title,
                active: index === 0,
                disabled: title === "Polygon",
                onSelect: set(title),
                groupLabel: "Popular",
                position: { index, count: tokens.length },
              },
            })
          )
        ),
    },
    checkOptions: {
      initial: "Ethereum",
      view: (h, chosen, set) =>
        h.div
          .attrs({
            role: "listbox",
            "aria-label": "Tokens",
            "aria-multiselectable": "true",
          })
          .children(
            ...tokens.map((title, index) =>
              ListRow(h, {
                ...content(h, title),
                option: {
                  id: `check-${index}`,
                  selected: chosen === title,
                  active: false,
                  check: true,
                  onSelect: set(title),
                },
              })
            )
          ),
    },
  }),
};
