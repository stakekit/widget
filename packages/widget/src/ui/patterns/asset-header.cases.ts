import { networkLogo, providerLogo, tokenLogo } from "../case-images.ts";
import { sampleCases } from "../case-samples.ts";
import { AssetHeader } from "../index.ts";

const token = { name: "ETH", src: tokenLogo, networkSrc: networkLogo };

export const AssetHeaderCases = sampleCases("AssetHeader", {
  default: (h) =>
    AssetHeader(h, {
      title: "Lido staked ETH",
      token,
      provider: { name: "Lido", label: "via Lido" },
      details: ["Ethereum", "stETH"],
      badges: [{ label: "Auto-compounding", tone: "accent" }],
    }),
  providerLogo: (h) =>
    AssetHeader(h, {
      title: "Lido staked ETH",
      token,
      provider: { name: "Lido", label: "via Lido", src: providerLogo },
      details: ["Ethereum"],
    }),
  titleOnly: (h) => AssetHeader(h, { title: "Lido staked ETH", token }),
  fallbackAndLongName: (h) =>
    AssetHeader(h, {
      title: "A yield with a very long name that has to be cut short somewhere",
      token: { name: "XYZ" },
      details: ["A network with a long name", "XYZ"],
    }),
  compact: (h) =>
    AssetHeader(h, {
      title: "Lido staked ETH",
      token,
      density: "compact",
      provider: { name: "Lido", label: "via Lido" },
    }),
});
