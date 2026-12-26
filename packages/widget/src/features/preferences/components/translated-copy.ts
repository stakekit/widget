import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { ExternalLink, RichText, TextBreak } from "../../../ui/index.ts";

/**
 * Translated copy with the tags the bundled copy and a host's
 * `customTranslations` write (spec §2): `<link0>` around a URL draws a link
 * to it, and `<br0/>` a line break. Returns the children to place in a
 * `Text`.
 */
export const translatedCopy = <M>(
  h: Html.H<M>,
  { t }: Translator,
  text: string
) =>
  RichText(h, {
    text,
    parts: {
      link0: (content, url) =>
        ExternalLink(h, {
          href: url,
          label: content,
          newTabLabel: t("shared.opens_in_new_tab"),
        }),
      br0: () => TextBreak(h),
    },
  });
