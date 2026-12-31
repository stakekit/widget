import { Option, Schema } from "effect";

import { config } from "../../../../shared/config/widget-defaults.ts";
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

const sessionKey = (session: string) =>
  `${config.appPrefix}@1//walletConnectApp/${session}`;

const read = (key: string) => pageStorage().getItem(key);
/** Replaces what `key` holds, with nothing if `stored` is `null`. */
const write = (key: string, stored: string | null) => {
  const storage = pageStorage();
  storage.removeItem(key);
  if (stored === null) return;
  try {
    storage.setItem(key, stored);
  } catch {
    // A full storage: the user opens the wallet by hand.
  }
};

/** The session whose app the page's choice is; unknown after a reload. */
let session: string | undefined;

/**
 * The app the SDK opens. It has one choice for the page, whatever session a
 * request is for, so each session's own is kept apart and put in its place.
 */
export const walletAppChoice = {
  /** As stored, for `restore`. */
  stored: () => read(choiceKey),
  restore: (stored: string | null) => write(choiceKey, stored),
  set: (app: WalletApp) => write(choiceKey, encodeChoice(app)),
  /** In an iframe the SDK opens any choice, a website too, over the host. */
  forgetWebsiteInIframe: () => {
    const website = Option.exists(
      decodeChoice(read(choiceKey) ?? ""),
      ({ href }) => isWebAddress(href)
    );
    if (website && isWalletIframe()) write(choiceKey, null);
  },
  /** Keeps the choice, made while pairing, as the one of `paired`. */
  keep: (paired: string) => {
    session = paired;
    write(sessionKey(paired), read(choiceKey));
  },
  /** Has the SDK open the app of `requested`, if it has one. */
  use: (requested: string) => {
    session = requested;
    write(choiceKey, read(sessionKey(requested)));
  },
  /** `ended` asks for nothing anymore; another session's choice stays. */
  forget: (ended: string) => {
    const app = read(sessionKey(ended));
    write(sessionKey(ended), null);
    const isChoice =
      session === undefined ? read(choiceKey) === app : session === ended;
    if (!isChoice) return;
    session = undefined;
    write(choiceKey, null);
  },
};
