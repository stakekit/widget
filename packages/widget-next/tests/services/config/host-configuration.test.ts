import { describe, expect, it } from "vitest";

import {
  checkHostConfiguration,
  type HostConfiguration,
  type MountedConfiguration,
} from "../../../src/services/config/host-configuration.ts";

const accepted = (host: HostConfiguration): MountedConfiguration => {
  const check = checkHostConfiguration(host, undefined);
  if (check._tag !== "Accepted") throw new Error("expected Accepted");
  return { host: check.host, configuration: check.configuration };
};

const provider = { provider: {}, type: "generic", currentAddress: "0xabc" };

describe("checkHostConfiguration", () => {
  it("accepts a Host Configuration and decodes it", () => {
    const check = checkHostConfiguration(
      { apiKey: "key", language: "fr", layout: "dashboard" },
      undefined
    );
    expect(check).toMatchObject({
      _tag: "Accepted",
      configuration: { apiKey: "key", language: "fr", layout: "dashboard" },
      warnings: [],
      errors: [],
    });
  });

  it("rejects an invalid value with its path", () => {
    expect(
      checkHostConfiguration(
        { apiKey: "key", language: "de" as "en" },
        undefined
      )
    ).toEqual({
      _tag: "Rejected",
      issues: [{ path: "language", message: "invalid value" }],
    });
  });

  it("rejects a cross-field rule with its message", () => {
    expect(
      checkHostConfiguration({ apiKey: "key", borrowEnabled: true }, undefined)
    ).toEqual({
      _tag: "Rejected",
      issues: [{ path: "layout", message: 'Borrow needs layout "dashboard"' }],
    });
  });

  it("accepts the Zerion variant without a chain picker", () => {
    expect(
      checkHostConfiguration({ apiKey: "key", variant: "zerion" }, undefined)
    ).toMatchObject({ _tag: "Accepted", configuration: { variant: "zerion" } });
  });

  it("drops an invalid appearance value with a warning", () => {
    const check = checkHostConfiguration(
      {
        apiKey: "key",
        appearance: { colors: { light: { accent: 3 as unknown as string } } },
      },
      undefined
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
      mounted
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

  it("holds cross-field rules against the mount values", () => {
    // Borrow stays off at mount, so the compact layout remains valid.
    const mounted = accepted({ apiKey: "key" });
    expect(
      checkHostConfiguration({ apiKey: "key", borrowEnabled: true }, mounted)
    ).toMatchObject({
      _tag: "Accepted",
      warnings: [{ path: "borrowEnabled" }],
    });
  });

  it("refuses to add or remove externalProviders after mount", () => {
    const without = accepted({ apiKey: "key" });
    expect(
      checkHostConfiguration(
        { apiKey: "key", externalProviders: provider as never },
        without
      )
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: undefined },
      errors: [
        {
          path: "externalProviders",
          message:
            "cannot be added or removed after mount; replace the element to change it",
        },
      ],
    });

    const withProvider = accepted({
      apiKey: "key",
      externalProviders: provider as never,
    });
    expect(
      checkHostConfiguration({ apiKey: "key" }, withProvider)
    ).toMatchObject({
      _tag: "Accepted",
      configuration: { externalProviders: { currentAddress: "0xabc" } },
      errors: [{ path: "externalProviders" }],
    });
  });
});
