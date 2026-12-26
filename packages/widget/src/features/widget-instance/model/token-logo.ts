import { Schema } from "effect";

import type { YieldMetadata } from "../../../domain/earn/yield.ts";
import { Network } from "../../../domain/network/network.ts";
import type { Token } from "../../../domain/token/token.ts";
import { isWalletNetwork } from "../../../domain/wallet/network.ts";
import type { WidgetConfig } from "../../../services/config/widget-config-model.ts";
import { networkLogoUrl } from "../../../shared/assets/network-logo.ts";
import { config } from "../../../shared/config/widget-defaults.ts";

/** The configuration fields a logo reads: the host's icon preferences. */
type LogoConfiguration = Pick<
  WidgetConfig,
  "chainIconMapping" | "hideNetworkLogo" | "hostProfile" | "tokenIconMapping"
>;

/**
 * A token's logo as plain values, shaped to spread into the Design System's
 * `TokenAvatar` and to pass as its patterns' `TokenLogo`.
 */
export type ResolvedTokenLogo = {
  /** The symbol or name: the avatar's label and its fallback's initial. */
  readonly name: string;
  readonly src?: string;
  /** The badge: the network's logo, or the provider's with `badge: "provider"`. */
  readonly networkSrc?: string;
};

export type TokenLogoOptions = {
  /** A yield's metadata: its logo and name stand for the token's. */
  readonly metadata?:
    | Pick<YieldMetadata, "logoURI" | "name" | "provider">
    | undefined;
  /**
   * The badge on the logo: the token's network (unless the host hides
   * network logos), the yield provider's logo, or none.
   */
  readonly badge?: "network" | "provider" | "none";
};

const isNetwork = Schema.is(Network);

const mappedNetworkIconUrl = (
  { chainIconMapping }: LogoConfiguration,
  network: Token["network"]
): string | undefined => {
  if (!isWalletNetwork(network)) return undefined;
  return typeof chainIconMapping === "function"
    ? chainIconMapping(network)
    : chainIconMapping?.[network];
};

const mappedTokenIconUrl = (
  { tokenIconMapping }: LogoConfiguration,
  token: Token
): string | undefined => {
  if (!tokenIconMapping) return undefined;
  if (typeof tokenIconMapping !== "function") {
    return tokenIconMapping[token.symbol];
  }
  // Hosts receive an `SKToken`, whose network is limited to `Network`.
  return isNetwork(token.network)
    ? tokenIconMapping({ ...token, network: token.network })
    : undefined;
};

/**
 * A network's logo with the host's icon mapping; `null` when the host hides
 * network logos.
 */
export const networkLogo = (
  configuration: LogoConfiguration,
  network: Token["network"]
): string | null =>
  configuration.hideNetworkLogo
    ? null
    : mappedNetworkIconUrl(configuration, network) || networkLogoUrl(network);

/** Zerion's icons for the tokens a host with its own icon set replaces. */
const zerionTokenIcon = (token: Token) => {
  if (token.address && token.symbol === "MATIC") {
    return `${config.zerion.iconsByAddress}${token.address}.png`;
  }
  if (token.symbol === "ETH") return zerionETHIcon;
  return token.logoURI;
};

const skETHIconUrlsSuffix = ["/tokens/eth.svg", "/tokens/steth2.svg"];
const zerionETHIcon = `${config.zerion.iconsByAddress}eth.png`;

const tokenUrls = (
  configuration: LogoConfiguration,
  token: Token,
  metadata: TokenLogoOptions["metadata"]
): {
  readonly name: string;
  readonly src: string | undefined;
  readonly providerSrc: string | undefined;
} => {
  const { hostTokenIconMapping } = configuration.hostProfile;
  if (metadata) {
    const usesZerionEth =
      hostTokenIconMapping &&
      skETHIconUrlsSuffix.some((suffix) => metadata.logoURI.endsWith(suffix));
    return {
      name: metadata.name,
      src: usesZerionEth ? zerionETHIcon : metadata.logoURI || token.logoURI,
      providerSrc: metadata.provider?.logoURI,
    };
  }
  const mappedUrl = mappedTokenIconUrl(configuration, token);
  if (mappedUrl) {
    return { name: token.name, src: mappedUrl, providerSrc: undefined };
  }
  return {
    name: token.name,
    src: hostTokenIconMapping ? zerionTokenIcon(token) : token.logoURI,
    providerSrc: undefined,
  };
};

/** A token's logo resolved with the host's icon mappings. */
export const tokenLogo = (
  configuration: LogoConfiguration,
  token: Token,
  options?: TokenLogoOptions
): ResolvedTokenLogo => {
  const { name, src, providerSrc } = tokenUrls(
    configuration,
    token,
    options?.metadata
  );
  const networkSrc = (() => {
    switch (options?.badge ?? "network") {
      case "none":
        return undefined;
      case "provider":
        return providerSrc;
      case "network":
        return networkLogo(configuration, token.network) ?? undefined;
    }
  })();
  return {
    name,
    ...(src ? { src } : {}),
    ...(networkSrc ? { networkSrc } : {}),
  };
};
