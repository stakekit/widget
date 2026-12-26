/**
 * The playground setup: the Host Configuration and harness modes a playground
 * page runs with. It lives in the page link, so a link reproduces a setup.
 * Only settings that differ from the defaults are written.
 *
 * The connection fields (`apiKey` and the API URLs) never come from the link
 * (`connection-settings.ts`), and `externalProviders` comes from the wallet
 * mode.
 */
import { Option, Schema, Struct } from "effect";

/** Default scripted wallet account. */
const scriptedWalletAccount = "0xB6c5273e79E2aDD234EBC07d87F3824e0f94B2F7";

/** Widget wallet list, a scripted host wallet, or a host wallet wrapping the injected EVM wallet. */
export const walletModes = ["builtin", "scripted", "injected"] as const;

export type WalletMode = (typeof walletModes)[number];

/** A Host Configuration as JSON: what the panel edits and the link carries. */
const Configuration = Schema.Record(Schema.String, Schema.Unknown);

export const PlaygroundSetupSchema = Schema.Struct({
  wallet: Schema.Literals(walletModes),
  scriptedAddress: Schema.String,
  /** Host Configuration fields as JSON; function samples as `{ "$sample": name }`. */
  configuration: Configuration,
  /** Renders a host button calling `openHelp` in the `footer` slot. */
  footerSlot: Schema.Boolean,
  /** Renders a host network picker in the `chain-picker` slot. */
  chainPickerSlot: Schema.Boolean,
  /** Shows the log of `yield-*` events under the widget. */
  eventLog: Schema.Boolean,
});

export type PlaygroundSetup = typeof PlaygroundSetupSchema.Type;

export const defaultPlaygroundSetup: PlaygroundSetup = {
  wallet: "builtin",
  scriptedAddress: scriptedWalletAccount,
  configuration: {
    layout: "dashboard",
    borrowEnabled: true,
    appearance: { colorScheme: "dark" },
  },
  footerSlot: false,
  chainPickerSlot: true,
  eventLog: false,
};

/**
 * Host variants that force the institutional wallet list (Finery); the widget
 * rejects a host wallet with it, so the wallet setting does not apply to them.
 */
export const fixedVariantWallet = (variant: unknown): WalletMode | undefined =>
  variant === "finery" ? "builtin" : undefined;

/** The wallet mode a setup mounts the widget with. */
export const mountedWallet = (setup: PlaygroundSetup): WalletMode =>
  fixedVariantWallet(setup.configuration.variant) ?? setup.wallet;

/** The page's own color scheme: the widget's, `system` following the browser. */
export const pageColorScheme = (
  setup: PlaygroundSetup
): "dark" | "light" | "system" => {
  const appearance = setup.configuration.appearance;
  const scheme =
    typeof appearance === "object" && appearance !== null
      ? Reflect.get(appearance, "colorScheme")
      : undefined;
  return scheme === "light" || scheme === "dark" ? scheme : "system";
};

const setupParam = "playground";

const decodeSetupChanges = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    PlaygroundSetupSchema.mapFields(Struct.map(Schema.optionalKey))
  )
);

/** Reads the setup from a page query string; a malformed one yields the defaults. */
export const readPlaygroundSetup = (search: string): PlaygroundSetup => {
  const raw = new URLSearchParams(search).get(setupParam);

  if (raw === null) return defaultPlaygroundSetup;

  return decodeSetupChanges(raw).pipe(
    Option.map((changes) => ({ ...defaultPlaygroundSetup, ...changes })),
    Option.getOrElse(() => {
      console.warn(
        `[playground] Ignoring the malformed "${setupParam}" link parameter`
      );
      return defaultPlaygroundSetup;
    })
  );
};

/** Writes the setup into a page query string, keeping its other parameters. */
export const writePlaygroundSetup = (
  search: string,
  setup: PlaygroundSetup
): string => {
  const params = new URLSearchParams(search);
  const changes = Object.fromEntries(
    Object.entries(setup).filter(
      ([key, value]) =>
        JSON.stringify(value) !==
        JSON.stringify(Reflect.get(defaultPlaygroundSetup, key))
    )
  );

  params.delete(setupParam);
  if (Object.keys(changes).length > 0) {
    params.set(setupParam, JSON.stringify(changes));
  }

  const query = params.toString();
  return query === "" ? "" : `?${query}`;
};
