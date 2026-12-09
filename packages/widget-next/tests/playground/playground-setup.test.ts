import { describe, expect, it } from "vitest";

import {
  defaultPlaygroundSetup,
  mountedWallet,
  readPlaygroundSetup,
  writePlaygroundSetup,
} from "../../playground/playground-setup.ts";

describe("Playground setup link", () => {
  it("opens with the defaults when the link carries no setup", () => {
    expect(readPlaygroundSetup("")).toEqual(defaultPlaygroundSetup);
    expect(readPlaygroundSetup("?token=avalanche-c-")).toEqual(
      defaultPlaygroundSetup
    );
  });

  it("restores changed settings from the link and keeps the widget's own parameters", () => {
    const setup = {
      ...defaultPlaygroundSetup,
      wallet: "scripted",
      configuration: {
        hideGasFee: true,
        yieldProviderOrder: { stake: ["benqi", "lido"] },
      },
    } as const;

    const search = writePlaygroundSetup("?token=avalanche-c-", setup);

    expect(new URLSearchParams(search).get("token")).toBe("avalanche-c-");
    expect(readPlaygroundSetup(search)).toEqual(setup);
  });

  it("leaves default settings out of the link", () => {
    expect(writePlaygroundSetup("", defaultPlaygroundSetup)).toBe("");
    expect(
      writePlaygroundSetup("?token=avalanche-c-", {
        ...defaultPlaygroundSetup,
        footerSlot: false,
      })
    ).toBe(
      `?token=avalanche-c-&playground=${encodeURIComponent('{"footerSlot":false}')}`
    );
  });

  it("falls back to the defaults for a malformed link", () => {
    expect(readPlaygroundSetup("?playground=not-json")).toEqual(
      defaultPlaygroundSetup
    );
    expect(
      readPlaygroundSetup(
        `?playground=${encodeURIComponent('{"wallet":"unknown"}')}`
      )
    ).toEqual(defaultPlaygroundSetup);
  });

  it("mounts the Finery variant on the built-in wallet list", () => {
    expect(
      mountedWallet({
        ...defaultPlaygroundSetup,
        wallet: "scripted",
        configuration: { variant: "finery" },
      })
    ).toBe("builtin");
  });
});
