import {
  brokenImage,
  darkLogo,
  networkLogo,
  providerLogo,
  tokenLogo,
  walletLogo,
} from "../case-images.ts";
import { sampleCases } from "../case-samples.ts";
import { Avatar, Card, IconAvatar, Stack, TokenAvatar } from "../index.ts";

const sizes = [
  "xs",
  "sm",
  "control",
  "md",
  "card",
  "lg",
  "hero",
  "xl",
] as const;

export const AvatarCases = sampleCases("Avatar", {
  image: (h) => Avatar(h, { src: tokenLogo, label: "Lido" }),
  fallback: (h) => Avatar(h, { src: brokenImage, label: "Lido" }),
  fallbackInitials: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Avatar(h, { label: "Lido Staked Ether" }),
      Avatar(h, { label: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" }),
      Avatar(h, { label: "Kiln", shape: "square" }),
      Avatar(h, { label: "Lido", size: "xs", key: "xs" }),
      // Letters past the basic plane, each two UTF-16 units long.
      Avatar(h, { label: "𝗦take 𝗙ish" }),
      Avatar(h, { label: "𝗦take", size: "xs" })
    ),
  sizes: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "end", wrap: true }).children(
      ...sizes.map((size) =>
        Avatar(h, { key: size, src: tokenLogo, label: `Ether ${size}`, size })
      )
    ),
  logos: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      Avatar(h, { src: providerLogo, label: "Provider" }),
      Avatar(h, { src: walletLogo, label: "Wallet", shape: "square" }),
      Avatar(h, { src: darkLogo, label: "Dark mark" }),
      Avatar(h, { src: networkLogo, label: "Network", shape: "square" })
    ),
});

export const TokenAvatarCases = sampleCases("TokenAvatar", {
  token: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "end" }).children(
      ...sizes.map((size) =>
        TokenAvatar(h, {
          key: size,
          src: tokenLogo,
          name: `ETH ${size}`,
          networkSrc: networkLogo,
          size,
        })
      )
    ),
  networkFails: (h) =>
    TokenAvatar(h, { src: tokenLogo, name: "ETH", networkSrc: brokenImage }),
  onCard: (h) =>
    Card(h).children(
      Stack(h, { direction: "row", gap: 8, align: "center" }).children(
        TokenAvatar(h, {
          src: tokenLogo,
          name: "ETH",
          networkSrc: networkLogo,
        }),
        TokenAvatar(h, {
          src: darkLogo,
          name: "Dark",
          networkSrc: networkLogo,
        }),
        TokenAvatar(h, {
          name: "Morpho Blue",
          networkSrc: networkLogo,
          size: "lg",
        })
      )
    ),
  badgeIcon: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      TokenAvatar(h, {
        key: "up",
        src: tokenLogo,
        name: "Sent",
        badgeIcon: "ArrowUpIcon",
      }),
      TokenAvatar(h, {
        key: "down",
        src: tokenLogo,
        name: "Received",
        badgeIcon: "ArrowDownIcon",
        size: "lg",
      })
    ),
  fallback: (h) => TokenAvatar(h, { src: brokenImage, name: "USDC" }),
  success: (h) =>
    TokenAvatar(h, {
      src: tokenLogo,
      name: "ETH",
      networkSrc: networkLogo,
      success: true,
      size: "hero",
    }),
  decorative: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      TokenAvatar(h, { src: brokenImage, name: "USDC", decorative: true }),
      h.span.children("USDC")
    ),
  account: (h) =>
    TokenAvatar(h, {
      account: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
      label: "Account",
      size: "card",
    }),
  accounts: (h) =>
    Stack(h, { direction: "row", gap: 8 }).children(
      ...[
        "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
        "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
        "0xdAC17F958D2ee523a2206206994597C13D831ec7",
      ].map((account) => TokenAvatar(h, { account }))
    ),
});

export const IconAvatarCases = sampleCases("IconAvatar", {
  icon: (h) =>
    Stack(h, { direction: "row", gap: 8, align: "center" }).children(
      IconAvatar(h, { icon: "WalletIcon" }),
      IconAvatar(h, { icon: "GlobeIcon", size: "lg" })
    ),
});
