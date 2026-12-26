import type { Html } from "effect/ui/html";

import type { Translator } from "../../../services/translation/widget-translation.ts";
import { ExternalLink, RichText, Text } from "../../../ui/index.ts";

const termsOfUseUrl = "https://docs.yield.xyz/docs/terms-of-use";
// The Terms of Use's own section on the risks of what the user confirms.
const riskDisclosuresUrl = `${termsOfUseUrl}#6-high-risk-investment-warning-and-risk-disclosures`;

/**
 * The legal line over a Review's confirm button, naming that button as it
 * reads, such as "Confirm anyway", with links to the Terms of Use and the
 * Risk Disclosures; following the Terms of Use sends `onTermsPress`.
 */
export const TransactionTerms = <M>(
  h: Html.H<M>,
  {
    action,
    onTermsPress,
    translator: { t },
  }: Readonly<{
    action: string;
    onTermsPress: M;
    translator: Translator;
  }>
) => {
  const newTabLabel = t("shared.opens_in_new_tab");
  return Text(h, { as: "p", variant: "caption", tone: "muted" }).children(
    ...RichText(h, {
      text: t("review.terms_of_use", { action }),
      parts: {
        underline0: (content) =>
          ExternalLink(h, {
            href: termsOfUseUrl,
            label: content,
            newTabLabel,
            onPress: onTermsPress,
          }),
        underline1: (content) =>
          ExternalLink(h, {
            href: riskDisclosuresUrl,
            label: content,
            newTabLabel,
          }),
      },
    })
  );
};
