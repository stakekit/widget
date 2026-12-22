import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "@effect/vitest";
import type { Connector } from "@wagmi/core";
import { Effect, Result } from "effect";

import { getCardanoConnectors } from "../../../src/services/wallet/internal/adapters/cardano/cardano-connector.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import type { WalletDescriptor } from "../../../src/services/wallet/wallet-descriptors.ts";
import { WalletNotAvailableError } from "../../../src/services/wallet/wallet-errors.ts";
import { signWithConnector } from "../../support/connector-signer.ts";
import { runWalletEffect } from "../../support/run-wallet-effect.ts";

// Mainnet enterprise address: header 0x61 followed by a 28-byte key hash.
const enterpriseAddressHex = `61${"00".repeat(28)}`;

/** The CIP-30 API an enabled extension returns. */
type Cip30Api = {
  readonly getUsedAddresses: () => Promise<ReadonlyArray<string>>;
  readonly signTx: (tx: string, partialSign: boolean) => Promise<string>;
};

/** A CIP-30 provider as an extension injects it into `window.cardano`. */
type Cip30Provider = {
  readonly name: string;
  readonly icon: string;
  readonly apiVersion: string;
  readonly enable: () => Promise<Cip30Api>;
};

const injected: Record<string, Cip30Provider> = {};

const inject = (
  id: string,
  name: string,
  api: Partial<Cip30Api> = {}
): void => {
  injected[id] = {
    name,
    icon: `data:image/svg+xml,${name}`,
    apiVersion: "0.1.0",
    enable: async () => ({
      getUsedAddresses: async () => [enterpriseAddressHex],
      signTx: async () => "",
      ...api,
    }),
  };
};

// CIP-30 wallets inject into `window.cardano`; Node has no `window`.
beforeAll(() => {
  vi.stubGlobal("window", { cardano: injected });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  for (const id of Object.keys(injected)) delete injected[id];
});

const descriptors = () => {
  const wallets = getCardanoConnectors({ runWalletEffect }).wallets.map(
    (createWallet) => createWallet({} as never)
  );
  const byId = (id: string): WalletDescriptor => {
    const wallet = wallets.find((candidate) => candidate.id === id);
    if (!wallet) throw new Error(`Cardano wallet ${id} missing`);
    return wallet;
  };
  return { byId, ids: wallets.map((wallet) => wallet.id) };
};

const detect = (wallet: WalletDescriptor) =>
  wallet.availability._tag === "Injected"
    ? wallet.availability.detect
    : Effect.die(`${wallet.id} is not an injected wallet`);

type TestConnector = Connector & {
  connect: () => Promise<{ accounts: ReadonlyArray<string> }>;
  signTransaction: (tx: string) => Effect.Effect<string, Error>;
};

const makeConnector = (wallet: WalletDescriptor) =>
  wallet.createConnector({} as never)({
    emitter: { emit: () => undefined },
    storage: null,
  } as never) as unknown as TestConnector;

const connect = (wallet: WalletDescriptor) => makeConnector(wallet).connect();

const connectError = (wallet: WalletDescriptor) =>
  Effect.promise(() =>
    connect(wallet).then(
      () => undefined,
      (cause: unknown) => cause
    )
  );

/** The address the wallet reports for its first used address. */
const connectedAddress = (usedAddress: string) =>
  Effect.gen(function* () {
    inject("eternl", "Eternl", {
      getUsedAddresses: async () => [usedAddress],
    });
    const { accounts } = yield* Effect.promise(() =>
      connect(descriptors().byId("eternl"))
    );
    return accounts[0];
  });

describe("Cardano wallet availability", () => {
  it.effect(
    "offers well-known extension wallets even when none is installed",
    () =>
      Effect.gen(function* () {
        const { byId } = descriptors();

        expect(byId("eternl").availability).toMatchObject({
          _tag: "Injected",
          installUrl: expect.stringMatching(/^https:\/\//),
        });
        expect(yield* detect(byId("eternl"))).toBe(false);

        inject("eternl", "Eternl");

        expect(yield* detect(byId("eternl"))).toBe(true);
      })
  );

  it.effect("lists and connects a detected wallet outside the catalogue", () =>
    Effect.gen(function* () {
      inject("begin", "Begin");
      const { byId } = descriptors();
      const begin = byId("begin");

      expect(begin).toMatchObject({
        name: "Begin",
        iconUrl: "data:image/svg+xml,Begin",
      });
      expect(begin.availability).toEqual({
        _tag: "Injected",
        detect: expect.anything(),
      });
      expect(yield* detect(begin)).toBe(true);

      const { accounts } = yield* Effect.promise(() => connect(begin));

      expect(accounts).toEqual([
        "addr1vyqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqkdl5mw",
      ]);
    })
  );

  it("skips injected entries that are not CIP-30 providers and names NuFi's snap MetaMask", () => {
    inject("nufiSnap", "NuFi");
    Object.assign(injected, {
      incomplete: { name: "Incomplete", icon: "data:," },
      enable: () => undefined,
    });
    const { byId, ids } = descriptors();

    expect(byId("nufiSnap")).toMatchObject({ name: "MetaMask" });
    expect(ids).not.toContain("incomplete");
    expect(ids).not.toContain("enable");
  });

  it.effect(
    "reports the wallet as unavailable when the extension is gone at connect",
    () =>
      Effect.gen(function* () {
        const error = yield* connectError(descriptors().byId("lace"));

        expect(error).toBeInstanceOf(WalletNotAvailableError);
        expect(error).toMatchObject({ walletId: "lace" });
      })
  );

  it.effect("fails to connect a wallet with no used address", () =>
    Effect.gen(function* () {
      inject("eternl", "Eternl", { getUsedAddresses: async () => [] });

      const error = yield* connectError(descriptors().byId("eternl"));

      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(WalletNotAvailableError);
    })
  );
});

// CIP-19's test vectors: its payment key hash, stake key hash, script hash and
// pointer (slot 2498243, tx 27, cert 3), assembled by address type.
const paymentKeyHash =
  "9493315cd92eb5d8c4304e67b7e16ae36d61d34502694657811a2c8e";
const stakeKeyHash = "337b62cfff6403a06a3acbc34f8c46003c69fe79a3628cefa9c47251";
const scriptHash = "c37b1b5dc0669f1d3c61a6fddb2e8fde96be87b881c60bce8e8d542f";
const pointer = "8198bd431b03";

const cip19Vectors: ReadonlyArray<readonly [string, string]> = [
  [
    `01${paymentKeyHash}${stakeKeyHash}`,
    "addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x",
  ],
  [
    `11${scriptHash}${stakeKeyHash}`,
    "addr1z8phkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gten0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgs9yc0hh",
  ],
  [
    `21${paymentKeyHash}${scriptHash}`,
    "addr1yx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzerkr0vd4msrxnuwnccdxlhdjar77j6lg0wypcc9uar5d2shs2z78ve",
  ],
  [
    `31${scriptHash}${scriptHash}`,
    "addr1x8phkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gt7r0vd4msrxnuwnccdxlhdjar77j6lg0wypcc9uar5d2shskhj42g",
  ],
  [
    `41${paymentKeyHash}${pointer}`,
    "addr1gx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer5pnz75xxcrzqf96k",
  ],
  [
    `51${scriptHash}${pointer}`,
    "addr128phkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtupnz75xxcrtw79hu",
  ],
  [
    `61${paymentKeyHash}`,
    "addr1vx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzers66hrl8",
  ],
  [
    `71${scriptHash}`,
    "addr1w8phkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtcyjy7wx",
  ],
  [
    `e1${stakeKeyHash}`,
    "stake1uyehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gh6ffgw",
  ],
  [
    `f1${scriptHash}`,
    "stake178phkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtcccycj5",
  ],
  [
    `00${paymentKeyHash}${stakeKeyHash}`,
    "addr_test1qz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgs68faae",
  ],
  [
    `10${scriptHash}${stakeKeyHash}`,
    "addr_test1zrphkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gten0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgsxj90mg",
  ],
  [
    `20${paymentKeyHash}${scriptHash}`,
    "addr_test1yz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzerkr0vd4msrxnuwnccdxlhdjar77j6lg0wypcc9uar5d2shsf5r8qx",
  ],
  [
    `30${scriptHash}${scriptHash}`,
    "addr_test1xrphkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gt7r0vd4msrxnuwnccdxlhdjar77j6lg0wypcc9uar5d2shs4p04xh",
  ],
  [
    `40${paymentKeyHash}${pointer}`,
    "addr_test1gz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer5pnz75xxcrdw5vky",
  ],
  [
    `50${scriptHash}${pointer}`,
    "addr_test12rphkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtupnz75xxcryqrvmw",
  ],
  [
    `60${paymentKeyHash}`,
    "addr_test1vz2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzerspjrlsz",
  ],
  [
    `70${scriptHash}`,
    "addr_test1wrphkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtcl6szpr",
  ],
  [
    `e0${stakeKeyHash}`,
    "stake_test1uqehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gssrtvn",
  ],
  [
    `f0${scriptHash}`,
    "stake_test17rphkx6acpnf78fuvxn0mkew3l0fd058hzquvz7w36x4gtcljw6kf",
  ],
];

describe("Cardano wallet address", () => {
  it.effect.each(cip19Vectors)(
    "encodes the used address %s as %s",
    ([hex, bech32]) =>
      Effect.gen(function* () {
        expect(yield* connectedAddress(hex)).toBe(bech32);
      })
  );

  it.effect("keeps an address the wallet already returns as bech32", () =>
    Effect.gen(function* () {
      const address =
        "addr1vx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzers66hrl8";

      expect(yield* connectedAddress(address)).toBe(address);
    })
  );
});

// Hand-assembled CBOR. A vkey witness is [vkey: bytes .size 32, signature:
// bytes .size 64].
const walletWitness = `825820${"11".repeat(32)}5840${"aa".repeat(64)}`;
const otherWitness = `825820${"22".repeat(32)}5840${"bb".repeat(64)}`;
// {2: 200}, the fee in a non-minimal 8-byte uint: re-encoding would change it.
const body = "a1021b00000000000000c8";

/** Connects a wallet whose `signTx` returns `witnessSet`, then signs `tx`. */
const signWith = (witnessSet: string | (() => Promise<string>), tx: string) =>
  Effect.gen(function* () {
    const requests: Array<readonly [string, boolean]> = [];
    inject("eternl", "Eternl", {
      signTx: async (unsigned, partialSign) => {
        requests.push([unsigned, partialSign]);
        return typeof witnessSet === "string" ? witnessSet : witnessSet();
      },
    });
    const connector = makeConnector(descriptors().byId("eternl"));
    yield* Effect.promise(() => connector.connect());
    const signed = yield* signWithConnector(connector, {
      address: "addr1owner",
      network: "cardano",
      tx,
    }).pipe(Effect.result);
    return { requests, signed };
  });

const signed = (witnessSet: string, tx: string) =>
  signWith(witnessSet, tx).pipe(
    Effect.flatMap(({ signed }) => Effect.fromResult(signed)),
    Effect.map((result) => ("signedTx" in result ? result.signedTx : result))
  );

describe("Cardano transaction signing", () => {
  it.effect("adds the wallet's key witness to an unwitnessed transaction", () =>
    Effect.gen(function* () {
      const tx = `84${body}a0f5f6`;
      const { requests, signed: result } = yield* signWith(
        `a10081${walletWitness}`,
        tx
      );

      expect(requests).toEqual([[tx, false]]);
      expect(result).toEqual(
        Result.succeed({
          broadcasted: false,
          signedTx: `84${body}a10081${walletWitness}f5f6`,
        })
      );
    })
  );

  it.effect(
    "appends to existing key witnesses, keeping other witnesses and their order",
    () =>
      Effect.gen(function* () {
        // {1: [], 0: [other]}; the wallet returns the existing witness too.
        const tx = `84${body}a201800081${otherWitness}f5f6`;

        expect(yield* signed(`a10082${otherWitness}${walletWitness}`, tx)).toBe(
          `84${body}a201800082${otherWitness}${walletWitness}f5f6`
        );
      })
  );

  it.effect("keeps the transaction's tag-258 set of key witnesses", () =>
    Effect.gen(function* () {
      expect(
        yield* signed(
          `a10081${walletWitness}`,
          `84${body}a100d9010281${otherWitness}f5f6`
        )
      ).toBe(`84${body}a100d9010282${otherWitness}${walletWitness}f5f6`);
      expect(
        yield* signed(
          `a100d9010281${walletWitness}`,
          `84${body}a10081${otherWitness}f5f6`
        )
      ).toBe(`84${body}a10082${otherWitness}${walletWitness}f5f6`);
    })
  );

  it.effect(
    "uses the wallet's tag-258 set when the transaction has no key witnesses",
    () =>
      Effect.gen(function* () {
        expect(
          yield* signed(`a100d9010281${walletWitness}`, `84${body}a0f5f6`)
        ).toBe(`84${body}a100d9010281${walletWitness}f5f6`);
      })
  );

  it.effect(
    "keeps the body, validity flag and auxiliary data byte for byte",
    () =>
      Effect.gen(function* () {
        // Invalid transaction with auxiliary data tagged 259 ({}).
        expect(
          yield* signed(`a10081${walletWitness}`, `84${body}a0f4d90103a0`)
        ).toBe(`84${body}a10081${walletWitness}f4d90103a0`);
        // Pre-Alonzo: [body, witnesses, metadata {0: ""}].
        expect(
          yield* signed(`a10081${walletWitness}`, `83${body}a0a10060`)
        ).toBe(`83${body}a10081${walletWitness}a10060`);
      })
  );

  it.effect("reads indefinite-length transactions and witness sets", () =>
    Effect.gen(function* () {
      // Body {2: 200, 7: (_ h'01', h'02'), 8: 1.0} with a chunked byte string
      // and a half float, in an indefinite array.
      const chunkedBody = "a3021900c8075f41014102ff08f93c00";

      expect(
        yield* signed(
          `a1009f${walletWitness}ff`,
          `9f${chunkedBody}bf009f${otherWitness}ffffd90103a0ff`
        )
      ).toBe(`9f${chunkedBody}a10082${otherWitness}${walletWitness}d90103a0ff`);
    })
  );

  it.effect(
    "returns the transaction unchanged when the wallet adds no key witness",
    () =>
      Effect.gen(function* () {
        const tx = `84${body}a10081${otherWitness}f5f6`;

        expect(yield* signed("", tx)).toBe(tx);
        expect(yield* signed("a0", tx)).toBe(tx);
      })
  );

  it.effect("fails as a signing error when signing fails", () =>
    Effect.gen(function* () {
      const tx = `84${body}a0f5f6`;
      const rejected = yield* signWith(
        () => Promise.reject(new Error("User declined")),
        tx
      );
      const malformed = yield* signWith(`a10081${walletWitness.slice(2)}`, tx);
      const notATransaction = yield* signWith(`a10081${walletWitness}`, "a0");

      for (const { signed: result } of [rejected, malformed, notATransaction]) {
        expect(result).toMatchObject({
          _tag: "Failure",
          failure: {
            _tag: "WalletSigningError",
            cause: {
              _tag: "WalletIntegrationError",
              operation: "cardano-sign-transaction",
            },
          },
        });
      }
    })
  );

  it.effect("reports a declined CIP-30 request as the user's rejection", () =>
    Effect.gen(function* () {
      const tx = `84${body}a0f5f6`;
      const declined = yield* signWith(
        () => Promise.reject({ code: 2, info: "user declined sign tx" }),
        tx
      );
      const proofFailed = yield* signWith(
        () => Promise.reject({ code: 1, info: "proof generation failed" }),
        tx
      );

      expect(declined.signed).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "WalletRequestCancelledError" },
      });
      expect(proofFailed.signed).toMatchObject({
        _tag: "Failure",
        failure: { _tag: "WalletSigningError" },
      });
    })
  );
});

describe("Cardano wallet connection", () => {
  it.effect("reports a refused connection as the user's cancellation", () =>
    Effect.gen(function* () {
      injected.eternl = {
        name: "Eternl",
        icon: "data:image/svg+xml,Eternl",
        apiVersion: "0.1.0",
        enable: () => Promise.reject({ code: -3, info: "user canceled" }),
      };

      const error = yield* connectError(descriptors().byId("eternl"));

      expect(error).toBeDefined();
      expect(isWalletRejection(error)).toBe(true);
    })
  );
});
