import { describe, expect, it } from "vitest";

import { hostValue, sampleValue } from "../../playground/host-fields.ts";
import {
  externalProvidersFor,
  toHostInput,
} from "../../playground/host-input.ts";
import { defaultPlaygroundSetup } from "../../playground/playground-setup.ts";

const storedConnection = {
  apiKey: "stored-key",
  baseUrl: "https://api.example/",
  yieldsApiUrl: "",
  borrowApiUrl: "",
};

const inputFor = (configuration: Readonly<Record<string, unknown>>) =>
  toHostInput(
    { ...defaultPlaygroundSetup, configuration },
    storedConnection,
    "env-key"
  );

describe("Playground Host Configuration", () => {
  it("never takes connection fields or externalProviders from the link", () => {
    const input = inputFor({
      apiKey: "link-key",
      baseUrl: "https://attacker.example/",
      yieldsApiUrl: "https://attacker.example/",
      borrowApiUrl: "https://attacker.example/",
      externalProviders: { type: "generic" },
      hideNetworkLogo: true,
    });

    expect(input).toEqual({
      apiKey: "stored-key",
      baseUrl: "https://api.example/",
      hideNetworkLogo: true,
    });
  });

  it("uses the env API key while none is stored", () => {
    expect(
      toHostInput(
        defaultPlaygroundSetup,
        { ...storedConnection, apiKey: "" },
        "env-key"
      ).apiKey
    ).toBe("env-key");
  });

  it("passes bad values through, so the element reports them", () => {
    expect(inputFor({ initialChain: "abc" }).initialChain).toBe("abc");
  });

  it("keeps a value's identity while the setup holds it", () => {
    const appearance = { colorScheme: "light" };
    expect(inputFor({ appearance }).appearance).toBe(appearance);
  });

  it("turns a named sample into the field's function form", () => {
    const mapWalletFn = hostValue("mapWalletFn", sampleValue("prefixNames"));
    expect(mapWalletFn).toBeTypeOf("function");
    expect(hostValue("mapWalletFn", sampleValue("prefixNames"))).toBe(
      mapWalletFn
    );
    expect(hostValue("appearance", sampleValue("prefixNames"))).toEqual(
      sampleValue("prefixNames")
    );
  });

  it("gives the same externalProviders while the wallet's account and chain stay", () => {
    const provider = {
      signMessage: async () => ({ type: "cancelled" as const }),
      switchChain: async () => {},
      sendTransaction: async () => ({ type: "cancelled" as const }),
      sendBorrowTransaction: async () => ({ type: "cancelled" as const }),
      signTypedData: async () => ({ type: "cancelled" as const }),
    };
    const first = externalProvidersFor(provider, {
      address: "0xabc",
      chainId: 1,
    });

    expect(
      externalProvidersFor(provider, { address: "0xabc", chainId: 1 })
    ).toBe(first);
    expect(
      externalProvidersFor(provider, { address: "0xabc", chainId: 10 })
    ).toMatchObject({ currentAddress: "0xabc", currentChain: 10 });
  });
});
