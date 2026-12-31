import type { Html } from "effect/ui/html";

import type { EarnYieldWithProvider } from "../../../domain/earn/yield-schema.ts";
import { getYieldCategory } from "../../../domain/earn/yield.ts";
import type { Translator } from "../../../services/translation/widget-translation.ts";
import { formatNetworkName } from "../../../shared/lib/formatters.ts";
import { AssetHeader } from "../../../ui/index.ts";
import {
  tokenLogo,
  type WidgetInstanceShare,
} from "../../widget-instance/index.ts";
import { formatDisplayTokenSymbol } from "../../yield-presentation/index.ts";

type YieldDetailsHeaderBadge = Readonly<{
  label: string;
  tone: "default" | "auto";
}>;

const badgeTones = {
  default: "neutral",
  auto: "accent",
} as const;

const formatDetailsTitle = (
  providerName: string,
  yieldDto: EarnYieldWithProvider
) => {
  const name = yieldDto.metadata.name;
  if (
    getYieldCategory(yieldDto) !== "stake" ||
    name.toLowerCase().includes(providerName.toLowerCase())
  ) {
    return name;
  }
  return `${name} via ${providerName}`;
};

/**
 * A yield's or position's header. A position's page passes `compact`: the
 * title is the yield's own name, as the line under it already names the
 * provider. A `status`, such as the yield's campaign state, leads the badges.
 */
export const YieldDetailsHeader = <M>(
  h: Html.H<M>,
  {
    density = "default",
    headerBadges,
    providerName,
    status = null,
    yieldDto,
    configuration,
    translator: { t },
  }: Readonly<{
    density?: "default" | "compact";
    headerBadges: ReadonlyArray<YieldDetailsHeaderBadge>;
    providerName: string;
    status?: Readonly<{
      label: string;
      tone: "info" | "neutral" | "warning";
    }> | null;
    yieldDto: EarnYieldWithProvider;
    /** The host's icon preferences, for the yield token's logo. */
    configuration: WidgetInstanceShare["configuration"];
    translator: Translator;
  }>
) => {
  const providerLogo = yieldDto.provider?.logoURI;
  return AssetHeader(h, {
    density,
    title:
      density === "compact"
        ? yieldDto.metadata.name
        : formatDetailsTitle(providerName, yieldDto),
    token: tokenLogo(configuration, yieldDto.outputToken ?? yieldDto.token, {
      metadata: {
        logoURI: yieldDto.metadata.logoURI,
        name: yieldDto.metadata.name,
        provider: yieldDto.provider,
      },
    }),
    provider: {
      name: providerName,
      label: t("positions.via", { providerName, count: 1 }),
      ...(providerLogo ? { src: providerLogo } : {}),
    },
    // A position's page reads "via Provider · Network"; its summary card
    // names the token with the amount.
    details:
      density === "compact"
        ? [formatNetworkName(yieldDto.network)]
        : [
            formatNetworkName(yieldDto.network),
            formatDisplayTokenSymbol(yieldDto),
          ],
    badges: [
      ...(status ? [status] : []),
      ...headerBadges.map((badge) => ({
        label: badge.label,
        tone: badgeTones[badge.tone],
      })),
    ],
  });
};
