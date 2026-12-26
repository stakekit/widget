const ofacUrl =
  "https://ofac.treasury.gov/sanctions-programs-and-country-information";
const ofsiUrl =
  "https://www.gov.uk/government/collections/financial-sanctions-regime-specific-consolidated-lists-and-releases";
const secUrl = "https://www.sec.or.th/TH/Pages/News_Detail.aspx?SECID=10018";

/** The copy a geo block shows, under `help_modals.geo_block`. */
export type GeoBlockNotice =
  | "ofac_ofsi"
  | "ofsi_crypto_ban"
  | "crypto_ban"
  | "ofac"
  | "ofsi"
  | "pending_litigation"
  | "staking_ban"
  | "default";

/** The sources a notice's `<link0>` and `<link1>` name. */
type NoticeLinks = Readonly<Partial<Record<"link0" | "link1", string>>>;

/** The notice for a geo block's tags, most specific first. */
export const geoBlockNotice = (
  tags: ReadonlySet<string>
): Readonly<{ key: GeoBlockNotice; links: NoticeLinks }> => {
  if (tags.has("OFAC") && tags.has("OFSI")) {
    return { key: "ofac_ofsi", links: { link0: ofacUrl, link1: ofsiUrl } };
  }
  if (tags.has("OFSI") && tags.has("Crypto Ban")) {
    return { key: "ofsi_crypto_ban", links: { link0: ofsiUrl } };
  }
  if (tags.has("Crypto Ban")) return { key: "crypto_ban", links: {} };
  if (tags.has("OFAC")) return { key: "ofac", links: { link0: ofacUrl } };
  if (tags.has("OFSI")) return { key: "ofsi", links: { link0: ofsiUrl } };
  if (tags.has("Pending Litigation")) {
    return { key: "pending_litigation", links: {} };
  }
  if (tags.has("Staking Ban")) {
    return { key: "staking_ban", links: { link0: secUrl } };
  }
  return { key: "default", links: {} };
};
