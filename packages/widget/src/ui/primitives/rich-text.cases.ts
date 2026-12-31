import { sampleCases } from "../case-samples.ts";
import {
  ExternalLink,
  RichText,
  Text,
  TextBreak,
  TextMark,
  TextStrong,
} from "../index.ts";

export const RichTextCases = sampleCases("RichText", {
  /** A link whose address the caller knows. */
  link: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "By staking you accept the <link0>Terms of Use</link0>.",
        parts: {
          link0: (content) =>
            ExternalLink(h, {
              href: "https://docs.yield.xyz/docs/terms-of-use",
              label: content,
              newTabLabel: "opens in a new tab",
            }),
        },
      })
    ),
  /** A link the translation writes as its own text. */
  linkFromText: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "Read more at <link0>https://yield.xyz/</link0>.",
        parts: {
          link0: (content, url) =>
            ExternalLink(h, {
              href: url,
              label: content,
              newTabLabel: "opens in a new tab",
            }),
        },
      })
    ),
  emphasis: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "Stake <mark0>100 ETH</mark0> and earn <bold>4.2%</bold> a year.",
        parts: {
          bold: (content) => TextStrong(h).children(content),
          mark0: (content) => TextMark(h).children(content),
        },
      })
    ),
  lineBreak: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "Earn self-custodial yield.<br0/>Find more on our website.",
        parts: { br0: () => TextBreak(h) },
      })
    ),
  nested: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "See the <link0>risks of <bold>staking</bold></link0> first.",
        parts: {
          bold: (content) => TextStrong(h).children(content),
          link0: (content) =>
            ExternalLink(h, {
              href: "https://docs.yield.xyz/",
              label: content,
              newTabLabel: "opens in a new tab",
            }),
        },
      })
    ),
  /** Tags no part draws, and tags left open, read as their text. */
  unknownTags: (h) =>
    Text(h, { as: "p" }).children(
      ...RichText(h, {
        text: "A <muted>quiet</muted> word, a stray </bold> and an open <bold>tag",
        parts: {},
      })
    ),
});
