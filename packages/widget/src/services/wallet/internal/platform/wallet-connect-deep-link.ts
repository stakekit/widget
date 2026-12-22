import { Option, Schema } from "effect";

import { pageStorage } from "../../../persistence/page-storage.ts";
import { isWalletIframe } from "../../browser-environment.ts";

/** A wallet's app or website, and the address its links start with. */
export type WalletApp = Readonly<{ name: string; href: string }>;

const pairingPath = "wc?uri=";

/** The app `getUri` links to; none for a bare `wc:` URI, which any may open. */
export const walletAppOf = (
  name: string,
  getUri: (uri: string) => string
): WalletApp | undefined => {
  const link = getUri("");
  return link.endsWith(pairingPath)
    ? { name, href: link.slice(0, -pairingPath.length) }
    : undefined;
};

const isWebAddress = (url: string) => /^https?:/i.test(url);

/**
 * Opens a wallet's pairing link. A website goes to a tab of its own: it must
 * not replace the host's page, which waits for the wallet. An app link does
 * not leave the page, and iOS follows one from the top window only.
 */
export const openDeepLink = (url: string) => {
  if (isWebAddress(url)) window.open(url, "_blank", "noopener,noreferrer");
  else if (isWalletIframe()) window.open(url, "_top");
  else window.location.assign(url);
};

// The SDK reads it on each request to a wallet and opens the app it names.
// AppKit writes the wallet picked in its dialog here as it closes.
const choiceKey = "WALLETCONNECT_DEEPLINK_CHOICE";
const Choice = Schema.fromJsonString(
  Schema.Struct({ name: Schema.String, href: Schema.String })
);
const decodeChoice = Schema.decodeOption(Choice);
const encodeChoice = Schema.encodeSync(Choice);

const read = () => pageStorage().getItem(choiceKey);
const write = (stored: string) => {
  try {
    pageStorage().setItem(choiceKey, stored);
  } catch {
    // A full storage: the user opens the wallet by hand.
  }
};
const forget = () => {
  pageStorage().removeItem(choiceKey);
};

/** The app the connected session's requests reopen, one for the page. */
export const walletAppChoice = {
  /** As stored, for `restore`. */
  stored: read,
  restore: write,
  set: (app: WalletApp) => write(encodeChoice(app)),
  forget,
  /** In an iframe the SDK opens any choice, a website too, over the host. */
  forgetWebsiteInIframe: () => {
    const website = Option.exists(decodeChoice(read() ?? ""), ({ href }) =>
      isWebAddress(href)
    );
    if (website && isWalletIframe()) forget();
  },
};
