import { describe, expect, it } from "vitest";

import { MiscChainIds } from "../../../src/domain/wallet/chain-ids.ts";
import {
  checkHostConfiguration,
  type HostConfiguration,
  HostConfigurationStore,
  type HostInput,
  type MountedConfiguration,
  rejectedPresentation,
} from "../../../src/services/config/host-configuration.ts";
import {
  decliningHostWallet,
  decliningRawWallet,
  InstanceWallet,
} from "../../support/host-wallet.ts";

/** A document without init params, outside Ledger Live. */
const connect = { href: "https://host.test/", isLedgerLive: false };

const accepted = (
  host: HostConfiguration,
  context: typeof connect = connect
): MountedConfiguration => {
  const check = checkHostConfiguration(host, undefined, context);
  if (check._tag !== "Accepted") throw new Error("expected Accepted");
  return {
    host: check.host,
    configuration: check.configuration,
    initParams: check.initParams,
  };
};

const provider = {
  provider: decliningHostWallet,
  type: "generic",
  currentAddress: "0xabc",
};

/** The same wallet on another account. */
const other = { ...provider, currentAddress: "0xdef" };

/** A store whose first configuration was accepted. */
const mountedStore = (host: HostInput) => {
  const store = new HostConfigurationStore(() => connect);
  store.writeFields("config", { apiKey: "key", ...host });
  expect(store.flush()).toMatchObject({ _tag: "Accepted", errors: [] });
  return store;
};

describe("HostConfigurationStore", () => {
  it("restores the latest accepted wallet after removal, but allows removal on reconnect", () => {
    const store = new HostConfigurationStore(() => connect);
    store.writeFields("config", { apiKey: "key", externalProviders: provider });
    expect(store.flush()).toMatchObject({ _tag: "Accepted", errors: [] });

    const changed = { ...provider, currentAddress: "0xdef" };
    store.writeFields("update", { externalProviders: changed });
    expect(store.flush()).toMatchObject({
      configuration: { externalProviders: { currentAddress: "0xdef" } },
      errors: [],
    });
    store.writeFields("config", { apiKey: "key", language: "fr" });
    expect(store.flush()).toMatchObject({
      configuration: {
        language: "fr",
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [{ path: "externalProviders" }],
    });
    expect(store.read("externalProviders")).toBe(changed);

    store.reset();
    store.writeFields("config", { apiKey: "key" });
    const reconnected = store.flush();
    expect(reconnected).toMatchObject({ _tag: "Accepted", errors: [] });
    expect(reconnected).not.toHaveProperty("configuration.externalProviders");
  });

  it("applies the host wallet of a rejected update at once, and the rest once the whole is valid", () => {
    const store = mountedStore({ language: "en", externalProviders: provider });

    store.write("language", "de");
    store.write("externalProviders", other);
    const issues = [{ path: "language", message: "invalid value" }];
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        language: "en",
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: issues,
    });
    expect(store.snapshot()).toEqual({
      apiKey: "key",
      language: "de",
      externalProviders: other,
    });

    // The whole is still invalid, so this write was not applied either.
    store.write("hideGasFee", true);
    expect(store.flush()).toEqual({
      _tag: "Rejected",
      initial: false,
      issues,
    });

    store.write("language", "fr");
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        language: "fr",
        hideGasFee: true,
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [],
    });
  });

  it("leaves nothing of a patch that is invalid by itself", () => {
    const store = new HostConfigurationStore(() => connect);
    const configuration = { apiKey: "key", language: "en" };
    store.writeFields("config", configuration);
    store.flush();

    store.writeFields("update", { language: "de", hideGasFee: true });
    expect(store.flush()).toMatchObject({
      configuration: { language: "en", hideGasFee: false },
      errors: [{ path: "language" }],
    });
    expect(store.snapshot()).toEqual(configuration);

    // NaN, which equals nothing, goes with its patch too.
    store.writeFields("update", { initialChain: Number.NaN });
    expect(store.flush()).toMatchObject({
      errors: [{ path: "initialChain" }],
    });
    expect(store.snapshot()).toEqual(configuration);

    store.writeFields("update", { hideGasFee: true, apiKey: "other" });
    expect(store.flush()).toMatchObject({
      configuration: { apiKey: "key", hideGasFee: false },
      errors: [{ path: "apiKey" }],
    });
    expect(store.snapshot()).toEqual(configuration);

    // A later write of the same batch corrects the value, not the patch.
    store.writeFields("update", { language: "de", hideGasFee: true });
    store.write("language", "fr");
    expect(store.flush()).toMatchObject({
      configuration: { language: "fr", hideGasFee: false },
      errors: [{ path: "language" }],
    });
    expect(store.snapshot()).toEqual({ apiKey: "key", language: "fr" });
  });

  it("reports an invalid patch that a config replaces, but not an invalid config", () => {
    const store = new HostConfigurationStore(() => connect);
    store.writeFields("config", null as never);
    store.writeFields("update", { language: "de" });
    store.writeFields("config", { apiKey: "key" });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      errors: [{ path: "language" }],
    });
  });

  it.each(["write", "update"] as const)(
    "keeps a valid %s of the value an invalid patch wrote before it",
    (kind) => {
      const store = mountedStore({ language: "en", hideGasFee: false });

      store.writeFields("update", { language: "de", hideGasFee: true });
      if (kind === "write") store.write("hideGasFee", true);
      else store.writeFields("update", { hideGasFee: true });
      expect(store.flush()).toMatchObject({
        configuration: { language: "en", hideGasFee: true },
        errors: [{ path: "language" }],
      });
      expect(store.snapshot()).toEqual({
        apiKey: "key",
        language: "en",
        hideGasFee: true,
      });
    }
  );

  it.each([
    ["does not decode", { language: "de" }, "language"],
    ["names a fixed field", { apiKey: "other" }, "apiKey"],
  ])(
    "mounts with the valid configuration when a patch in the first batch %s",
    (_, patch, path) => {
      const store = new HostConfigurationStore(() => connect);
      store.writeFields("config", { apiKey: "key" });
      store.writeFields("update", patch);
      expect(store.flush()).toMatchObject({
        _tag: "Accepted",
        configuration: { apiKey: "key" },
        errors: [{ path }],
      });
    }
  );

  it("reports a discarded patch beside what still makes the request invalid", () => {
    const store = new HostConfigurationStore(() => connect);
    store.write("language", "de");
    store.writeFields("update", { language: "de" });
    store.writeFields("update", { layout: "wide" });
    expect(store.flush()).toMatchObject({
      _tag: "Rejected",
      initial: true,
      issues: [{ path: "language" }, { path: "layout" }, { path: "apiKey" }],
    });
    expect(store.snapshot()).toEqual({ language: "de" });
  });

  it("presents a rejected request as it asks, but for its invalid fields", () => {
    const presentation = rejectedPresentation({
      appearance: { colorScheme: "dark" },
      borrowEnabled: "yes",
      language: "de",
      layout: "dashboard",
      variant: "utila",
    });
    expect(presentation).toMatchObject({
      appearance: { colorScheme: "dark" },
      hostProfile: { appearancePreset: "utila" },
      layout: "Dashboard",
    });
    expect(presentation.language).toBeUndefined();
  });

  it("remembers a patch that only the rest of the configuration makes invalid", () => {
    const store = new HostConfigurationStore(() => connect);
    store.writeFields("config", {
      apiKey: "key",
      borrowEnabled: true,
      layout: "dashboard",
    });
    store.flush();

    store.writeFields("update", { layout: "compact", language: "fr" });
    expect(store.flush()).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "layout" }],
    });
    store.writeFields("update", { layout: "dashboard" });
    expect(store.flush()).toMatchObject({
      configuration: { layout: "Dashboard", language: "fr" },
    });
  });

  it("does not remember removing the host wallet in a rejected update", () => {
    const store = new HostConfigurationStore(() => connect);
    store.writeFields("config", { apiKey: "key", externalProviders: provider });
    store.flush();

    store.writeFields("config", { apiKey: "key", language: "de" });
    expect(store.flush()).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "externalProviders" }, { path: "language" }],
    });
    expect(store.read("externalProviders")).toBe(provider);

    store.write("language", "fr");
    expect(store.flush()).toMatchObject({ _tag: "Accepted", errors: [] });
  });

  it("applies the other writes of a batch with a fixed field in a patch", () => {
    const store = new HostConfigurationStore(() => connect);
    store.writeFields("config", { apiKey: "key", language: "fr" });
    store.flush();
    store.writeFields("update", { language: "en" });
    store.writeFields("update", { apiKey: "other" });
    expect(store.flush()).toMatchObject({
      configuration: { apiKey: "key", language: "en" },
      errors: [{ path: "apiKey" }],
    });
    expect(store.snapshot()).toEqual({ apiKey: "key", language: "en" });
  });
});

describe("HostConfigurationStore with a host wallet in an invalid request", () => {
  it.each([
    {
      path: "layout",
      invalid: "compact",
      host: {
        borrowEnabled: true,
        layout: "dashboard",
        externalProviders: { ...provider, provider: new InstanceWallet() },
      },
      kept: { layout: "Dashboard" },
    },
    {
      path: "language",
      invalid: "de",
      host: { language: "fr", externalProviders: provider },
      kept: { language: "fr" },
    },
  ] as const)(
    "applies a new account while $path stays invalid",
    ({ path, invalid, host, kept }) => {
      const store = mountedStore(host);
      store.write(path, invalid);
      expect(store.flush()).toMatchObject({
        _tag: "Rejected",
        issues: [{ path }],
      });

      const moved = { ...host.externalProviders, currentAddress: "0xdef" };
      store.writeFields("update", { externalProviders: moved });
      expect(store.flush()).toMatchObject({
        _tag: "Accepted",
        configuration: {
          ...kept,
          externalProviders: { currentAddress: "0xdef" },
        },
        errors: [{ path }],
      });
      expect(store.read(path)).toBe(invalid);
    }
  );

  it("never reads the host's wallet object to tell whether it changed", () => {
    class ConnectingWallet extends InstanceWallet {
      get network(): never {
        throw new Error("network is not available yet");
      }
    }
    const store = mountedStore({
      externalProviders: { ...provider, provider: new ConnectingWallet() },
    });

    store.write("language", "de");

    expect(store.flush()).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "language" }],
    });
  });
  it("applies another wallet object on the same account", () => {
    const store = mountedStore({
      externalProviders: { ...provider, provider: new InstanceWallet() },
    });
    const next = new InstanceWallet();
    store.write("language", "de");
    store.write("externalProviders", { ...provider, provider: next });
    const flushed = store.flush();
    if (flushed._tag !== "Accepted") throw new Error("expected Accepted");
    expect(flushed.configuration.externalProviders?.provider).toBe(next);
  });

  it.each([
    ["an invalid value", { language: "de" }, "language"],
    ["a fixed field", { apiKey: "other" }, "apiKey"],
  ])("applies the wallet of a patch discarded for %s", (_, patch, path) => {
    const store = mountedStore({ language: "en", externalProviders: provider });
    store.writeFields("update", { ...patch, externalProviders: other });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        apiKey: "key",
        language: "en",
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [{ path }],
    });
    expect(store.snapshot()).toEqual({
      apiKey: "key",
      language: "en",
      externalProviders: other,
    });
  });

  it.each([
    {
      wallet: "on another account, with an invalid chain",
      invalid: { ...other, currentChain: "0x1" },
      paths: ["externalProviders.currentChain"],
    },
    {
      wallet: "on another account, without its functions",
      invalid: { ...other, provider: {} },
      paths: [
        "externalProviders.provider.sendTransaction",
        "externalProviders.provider.signMessage",
        "externalProviders.provider.switchChain",
      ],
    },
    {
      wallet: "on the same account and an invalid chain",
      invalid: { ...provider, currentChain: "0x1" },
      paths: ["externalProviders.currentChain"],
    },
    {
      wallet: "without an account",
      invalid: { ...provider, currentAddress: undefined },
      paths: ["externalProviders.currentAddress"],
    },
    {
      wallet: "that is null",
      invalid: null,
      paths: ["externalProviders"],
    },
  ])("disconnects the last account for a wallet $wallet", (testCase) => {
    const store = mountedStore({ externalProviders: provider });
    store.write("externalProviders", testCase.invalid);
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "" } },
      errors: testCase.paths.map((path) => ({ path })),
    });

    store.write("hideGasFee", true);
    expect(store.flush()).toMatchObject({ _tag: "Rejected" });

    store.write("externalProviders", other);
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        hideGasFee: true,
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [],
    });
  });

  it("disconnects the last account for a patch's invalid wallet, and takes later patches", () => {
    const store = mountedStore({ externalProviders: provider });
    store.writeFields("update", {
      externalProviders: { ...other, currentChain: "0x1" },
    });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "" } },
      errors: [{ path: "externalProviders.currentChain" }],
    });

    store.writeFields("update", { language: "fr" });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        language: "fr",
        externalProviders: { currentAddress: "" },
      },
      errors: [],
    });
  });

  it.each([
    ["the same address", "0xabc"],
    ["the same EVM address in other casing", "0xABC"],
  ])("keeps the account of an invalid wallet on %s", (_, currentAddress) => {
    const invalid = { ...provider, currentAddress, initToken: "ether" };
    const written = mountedStore({ externalProviders: provider });
    written.write("externalProviders", invalid);
    expect(written.flush()).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "externalProviders.initToken" }],
    });

    const patched = mountedStore({ externalProviders: provider });
    patched.writeFields("update", { externalProviders: invalid });
    expect(patched.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "0xabc" } },
      errors: [{ path: "externalProviders.initToken" }],
    });
  });

  it("disconnects for an invalid wallet whose non-EVM address differs in casing", () => {
    const solana = { ...provider, currentAddress: "7xKXtg", currentChain: 501 };
    const store = mountedStore({ externalProviders: solana });
    store.write("externalProviders", {
      ...solana,
      currentAddress: "7XKXTG",
      initToken: "ether",
    });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "" } },
      errors: [{ path: "externalProviders.initToken" }],
    });
  });

  it("does not bring back an account the host left when the wallet is removed", () => {
    const store = mountedStore({ externalProviders: provider });
    store.write("externalProviders", null);
    store.flush();
    store.writeFields("config", { apiKey: "key" });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "" } },
      errors: [{ path: "externalProviders" }],
    });
  });

  it("reports a wallet without a supported chain beside the invalid field, once", () => {
    const store = mountedStore({ externalProviders: provider });
    store.write("language", "de");
    store.write("externalProviders", { ...other, supportedChainIds: [324] });
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        externalProviders: { currentAddress: "0xdef", supportedChainIds: [] },
      },
      errors: [
        { path: "language" },
        { path: "externalProviders.supportedChainIds" },
      ],
    });

    store.write("hideGasFee", true);
    expect(store.flush()).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "language" }],
    });
  });
});

describe("HostConfigurationStore after a reset", () => {
  it("starts from what was last accepted, not from a rejected request", () => {
    const store = mountedStore({ language: "en", externalProviders: provider });
    store.write("language", "de");
    store.write("externalProviders", other);
    store.flush();

    store.reset();
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        language: "en",
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [],
    });
    expect(store.snapshot()).toEqual({
      apiKey: "key",
      language: "en",
      externalProviders: other,
    });
  });

  it("stays disconnected from the account an invalid wallet replaced", () => {
    const store = mountedStore({ externalProviders: provider });
    store.write("externalProviders", null);
    store.flush();

    store.reset();
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "" } },
      errors: [],
    });
  });

  it("keeps a raw wallet's networks and yields through a disconnect", () => {
    const raw = {
      type: "raw",
      currentAddress: "cosmos1abc",
      currentNetwork: "cosmos",
      enterableYieldIds: ["cosmos-atom-native-staking"],
      supportedNetworks: ["cosmos", "near"],
      provider: decliningRawWallet,
    };
    const store = mountedStore({ externalProviders: raw });
    const before = store.flush();
    if (before._tag !== "Accepted") throw new Error("expected Accepted");
    const disconnected = {
      _tag: "Accepted",
      configuration: {
        externalProviders: {
          ...before.configuration.externalProviders,
          currentAddress: "",
        },
      },
    };

    // Another network can bring another account, so the old one goes.
    store.write("externalProviders", {
      ...raw,
      currentNetwork: "near",
      supportedNetworks: "near",
    });
    expect(store.flush()).toMatchObject(disconnected);

    store.reset();
    expect(store.flush()).toMatchObject({ ...disconnected, errors: [] });
  });

  it("reports an invalid write that no flush checked", () => {
    const store = mountedStore({ language: "en", externalProviders: provider });
    store.write("language", "de");
    store.write("externalProviders", other);

    store.reset();
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: {
        language: "en",
        externalProviders: { currentAddress: "0xdef" },
      },
      errors: [{ path: "language" }],
    });
  });

  it("keeps a write that makes a rejected request valid", () => {
    const store = mountedStore({ language: "en" });
    store.write("language", "de");
    store.write("hideGasFee", true);
    store.flush();
    store.write("language", "fr");

    store.reset();
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { language: "fr", hideGasFee: true },
      errors: [],
    });
  });

  it("drops an ignored change that cannot mount", () => {
    const store = mountedStore({ language: "en" });
    // Borrow needs the dashboard Layout.
    store.write("borrowEnabled", true);
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      warnings: [{ path: "borrowEnabled" }],
    });

    store.reset();
    expect(store.flush()).toMatchObject({
      _tag: "Accepted",
      configuration: { borrowEnabled: false, language: "en" },
      errors: [],
    });
  });
});

describe("HostConfigurationStore with a wallet the widget can use no chain of", () => {
  it("reports the error once while it lasts, and again after a recovery", () => {
    const store = new HostConfigurationStore(() => connect);
    const errorsAfter = (write: HostConfiguration) => {
      store.writeFields("update", write);
      const flushed = store.flush();
      return flushed._tag === "Accepted"
        ? flushed.errors.map(({ path }) => path)
        : flushed;
    };
    const none = { ...provider, supportedChainIds: [324] } as never;
    const some = { ...provider, supportedChainIds: [1] } as never;
    store.write("apiKey", "key");

    expect(errorsAfter({ externalProviders: none })).toEqual([
      "externalProviders.supportedChainIds",
    ]);
    expect(errorsAfter({ language: "fr" })).toEqual([]);
    expect(errorsAfter({ externalProviders: some })).toEqual([]);
    expect(errorsAfter({ externalProviders: none })).toEqual([
      "externalProviders.supportedChainIds",
    ]);
  });
});

describe("checkHostConfiguration", () => {
  it("accepts a Host Configuration and decodes it", () => {
    const check = checkHostConfiguration(
      { apiKey: "key", language: "fr", layout: "dashboard" },
      undefined,
      connect
    );
    expect(check).toMatchObject({
      _tag: "Accepted",
      configuration: { apiKey: "key", language: "fr", layout: "Dashboard" },
      warnings: [],
      errors: [],
    });
  });

  it("rejects an invalid value with its path", () => {
    expect(
      checkHostConfiguration(
        { apiKey: "key", language: "de" as "en" },
        undefined,
        connect
      )
    ).toEqual({
      _tag: "Rejected",
      issues: [{ path: "language", message: "invalid value" }],
    });
  });

  it("tells an API key it never received from an invalid one", () => {
    expect(
      checkHostConfiguration({ language: "de" }, undefined, connect)
    ).toEqual({
      _tag: "Rejected",
      issues: [
        {
          path: "apiKey",
          message:
            "not received; set it in the browser, as React sets no properties while hydrating server-rendered HTML",
        },
        { path: "language", message: "invalid value" },
      ],
    });
    expect(
      checkHostConfiguration({ apiKey: 1 }, undefined, connect)
    ).toMatchObject({
      issues: [{ path: "apiKey", message: "invalid value" }],
    });
  });

  it("rejects a cross-field rule with its message", () => {
    expect(
      checkHostConfiguration(
        { apiKey: "key", borrowEnabled: true },
        undefined,
        connect
      )
    ).toEqual({
      _tag: "Rejected",
      issues: [{ path: "layout", message: 'Borrow needs layout "dashboard"' }],
    });
  });

  it("names each Borrow function the external provider lacks", () => {
    expect(
      checkHostConfiguration(
        {
          apiKey: "key",
          borrowEnabled: true,
          externalProviders: provider,
          layout: "dashboard",
        },
        undefined,
        connect
      )
    ).toEqual({
      _tag: "Rejected",
      issues: [
        {
          path: "externalProviders.provider.sendBorrowTransaction",
          message: "Borrow needs this external provider function",
        },
        {
          path: "externalProviders.provider.signTypedData",
          message: "Borrow needs this external provider function",
        },
      ],
    });
  });

  it("accepts the Zerion variant without a chain picker", () => {
    expect(
      checkHostConfiguration(
        { apiKey: "key", variant: "zerion" },
        undefined,
        connect
      )
    ).toMatchObject({ _tag: "Accepted", configuration: { variant: "zerion" } });
  });

  it("drops an invalid appearance value with a warning", () => {
    const check = checkHostConfiguration(
      {
        apiKey: "key",
        appearance: { colors: { light: { accent: 3 as unknown as string } } },
      },
      undefined,
      connect
    );
    expect(check).toMatchObject({
      _tag: "Accepted",
      warnings: [
        {
          path: "appearance.colors.light.accent",
          message: "invalid value dropped",
        },
      ],
    });
  });

  it("keeps mount-fixed and Wallet Topology fields at their mount values", () => {
    const mounted = accepted({
      apiKey: "key",
      isSafe: false,
      walletPolicy: { order: ["metamask"] },
    });
    const check = checkHostConfiguration(
      {
        apiKey: "other",
        isSafe: true,
        // An equal value in a new object is no change.
        walletPolicy: { order: ["metamask"] },
        hideGasFee: true,
      },
      mounted,
      connect
    );
    expect(check).toMatchObject({
      _tag: "Accepted",
      configuration: { apiKey: "key", isSafe: false, hideGasFee: true },
      warnings: [
        {
          path: "apiKey",
          message: "is read at mount; replace the element to change it",
        },
        {
          path: "isSafe",
          message:
            "is read when the wallets start; replace the element to change it",
        },
      ],
      errors: [],
    });
  });

  it("warns when a variant change would change the wallets", () => {
    const mounted = accepted({ apiKey: "key", variant: "default" });
    const walletsWarning = {
      path: "variant",
      message:
        "changes the wallets, which are read when the wallets start; replace the element to change them",
    };

    // Porto lists its own wallet catalogue; Finery forces institutional wallets.
    for (const variant of ["porto", "finery"] as const) {
      expect(
        checkHostConfiguration({ apiKey: "key", variant }, mounted, connect)
      ).toMatchObject({
        _tag: "Accepted",
        // The rest of the Host Profile follows the new variant.
        configuration: { variant },
        warnings: [walletsWarning],
      });
    }
    // Zerion keeps the default wallets.
    expect(
      checkHostConfiguration(
        { apiKey: "key", variant: "zerion" },
        mounted,
        connect
      )
    ).toMatchObject({ _tag: "Accepted", warnings: [] });
  });

  it("holds cross-field rules against the mount values", () => {
    // Borrow stays off at mount, so the compact layout remains valid.
    const mounted = accepted({ apiKey: "key" });
    expect(
      checkHostConfiguration(
        { apiKey: "key", borrowEnabled: true },
        mounted,
        connect
      )
    ).toMatchObject({
      _tag: "Accepted",
      warnings: [{ path: "borrowEnabled" }],
    });
  });

  it("refuses to add or remove externalProviders after mount", () => {
    const without = accepted({ apiKey: "key" });
    const added = checkHostConfiguration(
      { apiKey: "key", externalProviders: provider as never },
      without,
      connect
    );
    expect(added).toMatchObject({
      _tag: "Accepted",
      errors: [
        {
          path: "externalProviders",
          message:
            "cannot be added or removed after mount; replace the element to change it",
        },
      ],
    });
    expect(added).not.toHaveProperty("configuration.externalProviders");

    const withProvider = accepted({
      apiKey: "key",
      externalProviders: provider as never,
    });
    expect(
      checkHostConfiguration({ apiKey: "key" }, withProvider, connect)
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "0xabc" } },
      errors: [{ path: "externalProviders" }],
    });
  });

  it("decodes the init params and Ledger Live mode once, at connect", () => {
    const mounted = accepted(
      { apiKey: "key" },
      {
        href: "https://host.test/?embed=true&tab=positions",
        isLedgerLive: true,
      }
    );
    expect(mounted.configuration.isLedgerLive).toBe(true);
    expect(mounted.initParams.tab).toBe("positions");

    // A later check keeps the mount's, whatever the document says now.
    expect(
      checkHostConfiguration(
        { apiKey: "key", hideGasFee: true },
        mounted,
        connect
      )
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { isLedgerLive: true, hideGasFee: true },
      initParams: { tab: "positions" },
    });
  });

  it("keeps the host wallet's chain when the widget does not know it", () => {
    expect(
      checkHostConfiguration(
        {
          apiKey: "key",
          externalProviders: { ...provider, currentChain: 324 },
        },
        undefined,
        connect
      )
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentChain: 324 } },
      warnings: [],
      errors: [],
    });
  });

  it("drops the supported chains the widget does not know, naming each", () => {
    expect(
      checkHostConfiguration(
        {
          apiKey: "key",
          externalProviders: {
            ...provider,
            supportedChainIds: [324, 10, 1, 7_777_777],
          },
        },
        undefined,
        connect
      )
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { supportedChainIds: [1, 10] } },
      warnings: [
        {
          path: "externalProviders.supportedChainIds",
          message: "324 is not a chain the widget supports; entry dropped",
        },
        {
          path: "externalProviders.supportedChainIds",
          message: "7777777 is not a chain the widget supports; entry dropped",
        },
      ],
      errors: [],
    });
  });

  it.each([[[]], [[324]]])(
    "reports an error for supported chains the widget can use none of: %j",
    (supportedChainIds) => {
      expect(
        checkHostConfiguration(
          {
            apiKey: "key",
            externalProviders: {
              ...provider,
              currentChain: 324,
              supportedChainIds,
            },
          },
          undefined,
          connect
        )
      ).toMatchObject({
        // The wallet still applies: its chain is unsupported, not the last one.
        _tag: "Accepted",
        configuration: {
          externalProviders: { currentChain: 324, supportedChainIds: [] },
        },
        errors: [
          {
            path: "externalProviders.supportedChainIds",
            message: "names no chain the widget supports",
          },
        ],
      });
    }
  );

  it("rejects chain IDs that are not integers", () => {
    expect(
      checkHostConfiguration(
        {
          apiKey: "key",
          externalProviders: {
            ...provider,
            currentChain: "0x1",
            supportedChainIds: [1, 1.5],
          },
        },
        undefined,
        connect
      )
    ).toEqual({
      _tag: "Rejected",
      issues: [
        { path: "externalProviders.currentChain", message: "invalid value" },
        {
          path: "externalProviders.supportedChainIds.1",
          message: "invalid value",
        },
      ],
    });
  });

  it("reads the init token of an external provider when the URL has none", () => {
    const mounted = accepted({
      apiKey: "key",
      externalProviders: {
        ...provider,
        initToken: "ethereum-0x0000000000000000000000000000000000000001",
      } as never,
    });
    expect(mounted.initParams.network).toBe("ethereum");
  });
});

describe("a Raw External Provider's configuration", () => {
  const raw = {
    provider: decliningRawWallet,
    type: "raw",
    currentAddress: "cosmos1account",
  } as const;
  const check = (
    externalProviders: Record<string, unknown>,
    host: Record<string, unknown> = {}
  ) =>
    checkHostConfiguration(
      {
        apiKey: "key",
        externalProviders: { ...raw, ...externalProviders },
        ...host,
      },
      undefined,
      connect
    );

  it("takes networks by name, also those no generic host is offered", () => {
    const { configuration } = accepted({
      apiKey: "key",
      externalProviders: {
        ...raw,
        currentNetwork: "cosmos",
        supportedNetworks: ["tezos", "stellar", "cosmos", "ethereum", "cosmos"],
        publicKeys: { cosmosPubKey: "cosmos-key" },
        enterableYieldIds: ["cosmos-atom-native-staking"],
      },
    });

    expect(configuration.externalProviders).toEqual({
      ...raw,
      borrow: false,
      currentChain: "cosmoshub-4",
      supportedChainIds: [1, "cosmoshub-4", MiscChainIds.Tezos, 148],
      publicKeys: { cosmosPubKey: "cosmos-key" },
      enterableYieldIds: new Set(["cosmos-atom-native-staking"]),
    });
  });

  it("drops each unknown network with a warning", () => {
    expect(
      check({ supportedNetworks: ["ethereum", "dogecoin"] })
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { supportedChainIds: [1] } },
      warnings: [
        {
          path: "externalProviders.supportedNetworks",
          message:
            "dogecoin is not a network the widget supports; entry dropped",
        },
      ],
      errors: [],
    });
  });

  it.each([[[]], [["dogecoin"]]])(
    "reports an error for networks the widget can use none of: %j",
    (supportedNetworks) => {
      expect(check({ supportedNetworks })).toMatchObject({
        _tag: "Accepted",
        configuration: { externalProviders: { supportedChainIds: [] } },
        errors: [
          {
            path: "externalProviders.supportedNetworks",
            message: "names no network the widget supports",
          },
        ],
      });
    }
  );

  it.each(["dogecoin", "1", ""])(
    "keeps the current network %j as one no chain has",
    (currentNetwork) => {
      expect(check({ currentNetwork })).toMatchObject({
        _tag: "Accepted",
        configuration: {
          externalProviders: { currentChain: `unsupported:${currentNetwork}` },
        },
      });
    }
  );

  it("rejects Borrow with it", () => {
    expect(check({}, { borrowEnabled: true, layout: "dashboard" })).toEqual({
      _tag: "Rejected",
      issues: [
        {
          path: "externalProviders.type",
          message: 'Borrow needs an external provider of type "generic"',
        },
      ],
    });
  });

  it("needs its own wallet functions, and lets it leave out only two", () => {
    expect(check({ provider: { connect: "now" } })).toEqual({
      _tag: "Rejected",
      issues: ["connect", "sendTransaction", "switchNetwork"].map((method) => ({
        path: `externalProviders.provider.${method}`,
        message: "invalid value",
      })),
    });
    expect(check({ provider: decliningHostWallet })).toMatchObject({
      _tag: "Rejected",
      issues: [{ path: "externalProviders.provider.switchNetwork" }],
    });
  });
});
