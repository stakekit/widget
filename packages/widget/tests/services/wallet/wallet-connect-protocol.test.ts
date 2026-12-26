import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Fiber, Queue, Schema, Scope } from "effect";

import { pageStorage } from "../../../src/services/persistence/page-storage.ts";
import {
  CaipChainId,
  sharedSignClients,
  type WalletConnectProtocol,
  WalletConnectTopic,
} from "../../../src/services/wallet/internal/platform/wallet-connect-protocol.ts";
import { isWalletRejection } from "../../../src/services/wallet/wallet-cancellation.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";
import {
  type FakeSignClient,
  makeFakeSignClient,
  makeTestWalletConnect,
  makeWalletConnectTestStore,
  walletConnectSession,
} from "../../support/wallet-connect.ts";

const toChain = Schema.decodeSync(CaipChainId);
const toTopic = Schema.decodeSync(WalletConnectTopic);
const solanaChain = toChain("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp");
const solanaAccount = `${solanaChain}:wallet-public-key`;
const otherSolanaAccount = `${solanaChain}:other`;
const solanaProposal = {
  namespace: "solana",
  chains: [solanaChain],
  requiredMethods: [],
  optionalMethods: ["solana_signTransaction"],
} as const;
const cosmosAccount = "cosmos:cosmoshub-4:cosmos1abc";
const tronAccount = "tron:0x2b6653dc:TXYZ";
/** Approved for cosmos; the wallet also added a tron namespace. */
const cosmosAndTronSession = {
  topic: "cosmos-topic",
  expiry: 4_102_444_800,
  namespaces: {
    cosmos: { accounts: [cosmosAccount], methods: ["cosmos_signDirect"] },
    tron: { accounts: [tronAccount], methods: ["tron_signTransaction"] },
  },
};

describe("WalletConnect protocol", () => {
  it.live(
    "presents the proposal URI and resolves with only the requested namespace of the approval",
    () =>
      Effect.gen(function* () {
        const { modal, protocol, signClient } = yield* makeTestWalletConnect();
        const connecting = yield* protocol
          .connect(solanaProposal)
          .pipe(Effect.forkScoped);

        expect(yield* Queue.take(modal.opened)).toBe(
          "wc:proposal-1@2?relay-protocol=irn&symKey=00"
        );
        expect(signClient.state.proposals).toEqual([
          {
            optionalNamespaces: {
              solana: {
                chains: [solanaChain],
                methods: ["solana_signTransaction"],
                events: [],
              },
            },
          },
        ]);
        signClient.approve({
          topic: "approved-topic",
          expiry: 4_102_444_800,
          sessionProperties: { tron_method_version: "v1" },
          namespaces: {
            solana: {
              accounts: [solanaAccount],
              methods: ["solana_signTransaction"],
            },
            eip155: {
              accounts: ["eip155:1:0xabc"],
              methods: ["eth_sendTransaction"],
            },
          },
        });

        expect(yield* Fiber.join(connecting)).toEqual({
          topic: "approved-topic",
          namespace: "solana",
          accounts: [solanaAccount],
          methods: ["solana_signTransaction"],
          expiry: 4_102_444_800,
          sessionProperties: { tron_method_version: "v1" },
        });
        expect(modal.state.visible).toBeUndefined();
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("requests required methods in requiredNamespaces", () =>
    Effect.gen(function* () {
      const { modal, protocol, signClient } = yield* makeTestWalletConnect();
      yield* protocol
        .connect({
          namespace: "stellar",
          chains: [toChain("stellar:pubnet")],
          requiredMethods: ["stellar_signXDR"],
          optionalMethods: ["stellar_signMessage"],
        })
        .pipe(Effect.forkScoped);
      yield* Queue.take(modal.opened);

      expect(signClient.state.proposals).toEqual([
        {
          requiredNamespaces: {
            stellar: {
              chains: ["stellar:pubnet"],
              methods: ["stellar_signXDR"],
              events: [],
            },
          },
          optionalNamespaces: {
            stellar: {
              chains: ["stellar:pubnet"],
              methods: ["stellar_signMessage"],
              events: [],
            },
          },
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("resumes the pending proposal after the QR dialog is dismissed", () =>
    Effect.gen(function* () {
      const { modal, protocol, signClient } = yield* makeTestWalletConnect();
      const first = yield* protocol
        .connect(solanaProposal)
        .pipe(Effect.forkScoped);
      const uri = yield* Queue.take(modal.opened);
      yield* Effect.promise(() => modal.modal.close());
      expect(isWalletRejection(yield* Effect.flip(Fiber.join(first)))).toBe(
        true
      );

      const retry = yield* protocol
        .connect(solanaProposal)
        .pipe(Effect.forkScoped);
      expect(yield* Queue.take(modal.opened)).toBe(uri);
      signClient.approve(
        walletConnectSession({
          topic: "approved-topic",
          namespace: "solana",
          accounts: [solanaAccount],
        })
      );

      expect((yield* Fiber.join(retry)).topic).toBe("approved-topic");
      expect(signClient.state.proposals).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "adopts a session approved after the QR dialog was dismissed without proposing again",
    () =>
      Effect.gen(function* () {
        const { modal, protocol, signClient } = yield* makeTestWalletConnect();
        const first = yield* protocol
          .connect(solanaProposal)
          .pipe(Effect.forkScoped);
        yield* Queue.take(modal.opened);
        yield* Effect.promise(() => modal.modal.close());
        expect(isWalletRejection(yield* Effect.flip(Fiber.join(first)))).toBe(
          true
        );

        signClient.approve(
          walletConnectSession({
            topic: "late-topic",
            namespace: "solana",
            accounts: [solanaAccount],
          })
        );
        // Lets the still-running approval settle with nobody waiting on it.
        yield* Effect.sleep("20 millis");

        expect((yield* protocol.connect(solanaProposal)).topic).toBe(
          "late-topic"
        );
        expect(signClient.state.proposals).toHaveLength(1);
        expect(modal.state.visible).toBeUndefined();
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live.each([
    { code: 5000, message: "User rejected." },
    { code: 5002, message: "User rejected methods." },
    { code: -32_000, message: "User rejected the request" },
    { message: "Connection request reset. Please try again." },
  ])("reports a proposal rejected with %o as a wallet cancellation", (cause) =>
    Effect.gen(function* () {
      const { modal, protocol, signClient } = yield* makeTestWalletConnect();
      const connecting = yield* protocol
        .connect(solanaProposal)
        .pipe(Effect.forkScoped);
      yield* Queue.take(modal.opened);
      signClient.reject(cause);

      expect(
        isWalletRejection(yield* Effect.flip(Fiber.join(connecting)))
      ).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "restores only unexpired sessions with the namespace's accounts and skips invalid entries",
    () =>
      Effect.gen(function* () {
        const valid = walletConnectSession({
          topic: "valid-topic",
          namespace: "solana",
          accounts: [solanaAccount],
          methods: ["solana_signMessage"],
        });
        const { protocol } = yield* makeTestWalletConnect(
          makeFakeSignClient({
            sessions: [
              null,
              { topic: 42 },
              walletConnectSession({
                topic: "expired-topic",
                namespace: "solana",
                accounts: [solanaAccount],
                expiry: 1,
              }),
              walletConnectSession({
                topic: "cosmos-topic",
                namespace: "cosmos",
                accounts: ["cosmos:cosmoshub-4:cosmos1abc"],
              }),
              {
                topic: "chain-keyed-topic",
                expiry: 4_102_444_800,
                sessionProperties: { malformed: 1 },
                namespaces: {
                  [solanaChain]: {
                    accounts: [solanaAccount],
                    methods: ["solana_signTransaction"],
                  },
                  eip155: { accounts: "malformed" },
                },
              },
              valid,
            ],
          })
        );

        expect(yield* protocol.sessions("solana")).toEqual([
          {
            topic: "chain-keyed-topic",
            namespace: "solana",
            accounts: [solanaAccount],
            methods: ["solana_signTransaction"],
            expiry: 4_102_444_800,
            sessionProperties: {},
          },
          {
            topic: "valid-topic",
            namespace: "solana",
            accounts: [solanaAccount],
            methods: ["solana_signMessage"],
            expiry: valid.expiry,
            sessionProperties: {},
          },
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("routes a remote session end only to that topic's listeners", () =>
    Effect.gen(function* () {
      const { protocol, signClient } = yield* makeTestWalletConnect(
        makeFakeSignClient({
          sessions: [
            walletConnectSession({
              topic: "first-topic",
              namespace: "solana",
              accounts: [solanaAccount],
            }),
          ],
        })
      );
      yield* protocol.sessions("solana");
      const ended: Array<string> = [];
      protocol.subscribe(toTopic("first-topic"), {
        onAccounts: () => {},
        onEnded: () => ended.push("first"),
      });
      const unsubscribe = protocol.subscribe(toTopic("second-topic"), {
        onAccounts: () => {},
        onEnded: () => ended.push("second"),
      });

      signClient.end("first-topic");
      unsubscribe();
      signClient.end("second-topic");

      expect(ended).toEqual(["first"]);
      expect(yield* protocol.sessions("solana")).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("follows the account the wallet selects in a session", () =>
    Effect.gen(function* () {
      const session = (accounts: ReadonlyArray<string>) =>
        walletConnectSession({
          topic: "followed-topic",
          namespace: "solana",
          accounts,
        });
      const { protocol, signClient } = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions: [session([solanaAccount])] })
      );
      const [restored] = yield* protocol.sessions("solana");
      if (!restored) return yield* Effect.die("No session was restored");
      const reported: Array<ReadonlyArray<string>> = [];
      protocol.subscribe(restored.topic, {
        onAccounts: (accounts) => reported.push(accounts),
        onEnded: () => {},
      });
      const accounts = protocol
        .sessions("solana")
        .pipe(Effect.map(([current]) => current?.accounts));

      // Wallets send bare or CAIP-10 addresses.
      signClient.changeAccounts("followed-topic", solanaChain, ["second"]);
      expect(yield* accounts).toEqual([`${solanaChain}:second`]);
      signClient.changeAccounts("followed-topic", solanaChain, [
        `${solanaChain}:third`,
      ]);
      expect(yield* accounts).toEqual([`${solanaChain}:third`]);
      signClient.changeAccounts("other-topic", solanaChain, ["fourth"]);
      signClient.update(session([`${solanaChain}:fifth`]));
      expect(yield* accounts).toEqual([`${solanaChain}:fifth`]);
      signClient.changeAccounts("followed-topic", solanaChain, []);

      expect(reported).toEqual([
        [`${solanaChain}:second`],
        [`${solanaChain}:third`],
        [`${solanaChain}:fifth`],
        [],
      ]);
      expect(yield* protocol.sessions("solana")).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("disconnects only the requested session", () =>
    Effect.gen(function* () {
      const { protocol, signClient } = yield* makeTestWalletConnect(
        makeFakeSignClient({
          sessions: ["first-topic", "second-topic"].map((topic) =>
            walletConnectSession({
              topic,
              namespace: "solana",
              accounts: [solanaAccount],
            })
          ),
        })
      );

      yield* protocol.disconnect(toTopic("first-topic"));

      expect(signClient.state.disconnects).toEqual(["first-topic"]);
      expect(
        (yield* protocol.sessions("solana")).map(({ topic }) => topic)
      ).toEqual(["second-topic"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "decodes request responses and maps wallet rejections to cancellations",
    () =>
      Effect.gen(function* () {
        const { protocol, signClient } = yield* makeTestWalletConnect();
        const request = {
          topic: toTopic("session-topic"),
          chainId: solanaChain,
          method: "solana_signMessage",
          params: { message: "hello" },
          response: Schema.Struct({ signature: Schema.String }),
        };

        signClient.state.respond = async () => ({ signature: "signed" });
        expect(yield* protocol.request(request)).toEqual({
          signature: "signed",
        });
        expect(signClient.state.requests).toEqual([
          {
            topic: "session-topic",
            chainId: solanaChain,
            request: {
              method: "solana_signMessage",
              params: { message: "hello" },
            },
          },
        ]);

        signClient.state.respond = async () => ({ signature: 42 });
        const malformed = yield* Effect.flip(protocol.request(request));
        expect(malformed._tag).toBe("WalletIntegrationError");
        expect(isWalletRejection(malformed)).toBe(false);

        for (const code of [4001, 5000]) {
          signClient.state.respond = async () => {
            throw { code, message: "Rejected by wallet" };
          };
          expect(
            isWalletRejection(yield* Effect.flip(protocol.request(request)))
          ).toBe(true);
        }
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "does not load the WalletConnect client on page load before any session was approved",
    () =>
      Effect.gen(function* () {
        const { protocol, clientLoads } = yield* makeTestWalletConnect();

        expect(yield* protocol.sessions("solana")).toEqual([]);
        expect(clientLoads()).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("restores a session approved during an earlier page load", () =>
    Effect.gen(function* () {
      const store = yield* makeWalletConnectTestStore();
      const firstPage = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      const connecting = yield* firstPage.protocol
        .connect(solanaProposal)
        .pipe(Effect.forkScoped);
      yield* Queue.take(firstPage.modal.opened);
      firstPage.signClient.approve(
        walletConnectSession({
          topic: "approved-topic",
          namespace: "solana",
          accounts: [solanaAccount],
        })
      );
      yield* Fiber.join(connecting);

      const reloaded = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions: firstPage.signClient.state.sessions }),
        { store }
      );

      expect(
        (yield* reloaded.protocol.sessions("solana")).map(({ topic }) => topic)
      ).toEqual(["approved-topic"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("returns a session only for the namespace it was approved for", () =>
    Effect.gen(function* () {
      const store = yield* makeWalletConnectTestStore();
      const firstPage = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      const connecting = yield* firstPage.protocol
        .connect({
          namespace: "cosmos",
          chains: [toChain("cosmos:cosmoshub-4")],
          requiredMethods: [],
          optionalMethods: ["cosmos_signDirect"],
        })
        .pipe(Effect.forkScoped);
      yield* Queue.take(firstPage.modal.opened);
      firstPage.signClient.approve(cosmosAndTronSession);
      expect((yield* Fiber.join(connecting)).accounts).toEqual([cosmosAccount]);
      expect(yield* firstPage.protocol.sessions("tron")).toEqual([]);

      const reloaded = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions: firstPage.signClient.state.sessions }),
        { store }
      );

      expect(
        (yield* reloaded.protocol.sessions("cosmos")).map(({ topic }) => topic)
      ).toEqual(["cosmos-topic"]);
      expect(yield* reloaded.protocol.sessions("tron")).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("ignores namespaces the wallet adds to an approved session", () =>
    Effect.gen(function* () {
      const signClient = makeFakeSignClient({
        sessions: [
          walletConnectSession({
            topic: "cosmos-topic",
            namespace: "cosmos",
            accounts: [cosmosAccount],
          }),
        ],
      });
      const { protocol } = yield* makeTestWalletConnect(signClient, {
        store: yield* makeWalletConnectTestStore({ "cosmos-topic": "cosmos" }),
      });
      expect(yield* protocol.sessions("tron")).toEqual([]);

      // session_update
      signClient.state.sessions = [cosmosAndTronSession];

      expect(
        (yield* protocol.sessions("cosmos")).map(({ topic }) => topic)
      ).toEqual(["cosmos-topic"]);
      expect(yield* protocol.sessions("tron")).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  describe("the wallet app a request reopens", () => {
    const key = "WALLETCONNECT_DEEPLINK_CHOICE";
    /** Two wallets, each connected by picking its app in AppKit. */
    const connectTwo = Effect.gen(function* () {
      const fixture = yield* makeTestWalletConnect(
        makeFakeSignClient({
          // The SDK reads the app as it sends the request.
          request: async () => pageStorage().getItem(key),
        })
      );
      const { modal, protocol, signClient } = fixture;
      const pair = Effect.fnUntraced(function* (
        namespace: "solana" | "tron",
        account: string
      ) {
        const connecting = yield* protocol
          .connect({
            namespace,
            chains: [toChain(account.split(":").slice(0, 2).join(":"))],
            requiredMethods: [],
          })
          .pipe(Effect.forkScoped);
        yield* Queue.take(modal.opened);
        pageStorage().setItem(key, `${namespace}-app`);
        signClient.approve(
          walletConnectSession({
            topic: `${namespace}-topic`,
            namespace,
            accounts: [account],
          })
        );
        yield* Fiber.join(connecting);
      });
      yield* pair("tron", tronAccount);
      yield* pair("solana", solanaAccount);
      return fixture;
    });
    const reopened = (
      protocol: WalletConnectProtocol,
      namespace: "solana" | "tron"
    ) =>
      protocol.request({
        topic: toTopic(`${namespace}-topic`),
        chainId: toChain("tron:0x2b6653dc"),
        method: "sign",
        params: {},
        response: Schema.NullOr(Schema.String),
      });

    it.live("is the session's own, for a reused session too", () =>
      Effect.gen(function* () {
        const { protocol, signClient, store } = yield* connectTwo;

        const reused = yield* protocol.connect({
          namespace: "tron",
          chains: [toChain("tron:0x2b6653dc")],
          requiredMethods: [],
          reuse: ([session]) => session,
        });
        expect(reused.topic).toBe("tron-topic");
        expect(yield* reopened(protocol, "tron")).toBe("tron-app");
        expect(yield* reopened(protocol, "solana")).toBe("solana-app");

        const reloaded = yield* makeTestWalletConnect(signClient, { store });
        expect(yield* reopened(reloaded.protocol, "tron")).toBe("tron-app");
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
    );

    it.live("goes with its session and no other", () =>
      Effect.gen(function* () {
        const { protocol, signClient } = yield* connectTwo;

        signClient.end("tron-topic");
        expect(pageStorage().getItem(key)).toBe("solana-app");
        expect(yield* reopened(protocol, "tron")).toBeNull();
        expect(yield* reopened(protocol, "solana")).toBe("solana-app");

        yield* protocol.disconnect(toTopic("solana-topic"));
        expect(pageStorage().getItem(key)).toBeNull();
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
    );
  });

  it.live("does not restore a stored session this widget never approved", () =>
    Effect.gen(function* () {
      const { protocol } = yield* makeTestWalletConnect(
        makeFakeSignClient({
          sessions: ["foreign-topic", "own-topic"].map((topic) =>
            walletConnectSession({
              topic,
              namespace: "solana",
              accounts: [solanaAccount],
            })
          ),
        }),
        { store: yield* makeWalletConnectTestStore({ "own-topic": "solana" }) }
      );

      expect(
        (yield* protocol.sessions("solana")).map(({ topic }) => topic)
      ).toEqual(["own-topic"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "forgets the owner of a session that ended, was disconnected or expired",
    () =>
      Effect.gen(function* () {
        const topics = ["ended", "disconnected", "expired", "live"];
        const store = yield* makeWalletConnectTestStore(
          Object.fromEntries(topics.map((topic) => [topic, "solana"] as const))
        );
        const { protocol, signClient } = yield* makeTestWalletConnect(
          makeFakeSignClient({
            sessions: topics.map((topic) =>
              walletConnectSession({
                topic,
                namespace: "solana",
                accounts: [solanaAccount],
                ...(topic === "expired" && { expiry: 1 }),
              })
            ),
          }),
          { store }
        );

        expect(
          (yield* protocol.sessions("solana")).map(({ topic }) => topic)
        ).toEqual(["ended", "disconnected", "live"]);
        signClient.end("ended");
        yield* protocol.disconnect(toTopic("disconnected"));
        // Lets the remote end's owner removal run.
        yield* Effect.sleep("10 millis");

        expect(yield* store.owners.topics).toEqual(["live"]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("forgets a session it cannot tell the wallet about", () =>
    Effect.gen(function* () {
      const store = yield* makeWalletConnectTestStore({ topic: "solana" });
      const signClient = makeFakeSignClient({
        sessions: [
          walletConnectSession({
            topic: "topic",
            namespace: "solana",
            accounts: [solanaAccount],
          }),
        ],
      });
      const { protocol } = yield* makeTestWalletConnect(
        {
          ...signClient,
          client: {
            ...signClient.client,
            // As the SDK while the relay is unreachable: the session stays.
            disconnect: async () => {
              throw new Error("No internet connection detected");
            },
          },
        },
        { store }
      );
      expect(yield* protocol.sessions("solana")).toHaveLength(1);

      expect(
        yield* Effect.exit(protocol.disconnect(toTopic("topic")))
      ).toMatchObject({ _tag: "Failure" });

      expect(yield* protocol.sessions("solana")).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "keeps every topic owned when two tabs sharing storage approve sessions",
    () =>
      Effect.gen(function* () {
        const store = yield* makeWalletConnectTestStore();
        const firstTab = yield* makeTestWalletConnect(makeFakeSignClient(), {
          store,
        });
        const secondTab = yield* makeTestWalletConnect(makeFakeSignClient(), {
          store,
        });
        const cosmosProposal = {
          namespace: "cosmos",
          chains: [toChain("cosmos:cosmoshub-4")],
          requiredMethods: [],
        } as const;
        const firstConnecting = yield* firstTab.protocol
          .connect(solanaProposal)
          .pipe(Effect.forkScoped);
        const secondConnecting = yield* secondTab.protocol
          .connect(cosmosProposal)
          .pipe(Effect.forkScoped);
        yield* Queue.take(firstTab.modal.opened);
        yield* Queue.take(secondTab.modal.opened);

        secondTab.signClient.approve(
          walletConnectSession({
            topic: "cosmos-topic",
            namespace: "cosmos",
            accounts: [cosmosAccount],
          })
        );
        firstTab.signClient.approve(
          walletConnectSession({
            topic: "solana-topic",
            namespace: "solana",
            accounts: [solanaAccount],
          })
        );
        yield* Fiber.join(firstConnecting);
        yield* Fiber.join(secondConnecting);

        const reloaded = yield* makeTestWalletConnect(
          makeFakeSignClient({
            sessions: [
              ...firstTab.signClient.state.sessions,
              ...secondTab.signClient.state.sessions,
            ],
          }),
          { store }
        );

        expect(
          (yield* reloaded.protocol.sessions("solana")).map(
            ({ topic }) => topic
          )
        ).toEqual(["solana-topic"]);
        expect(
          (yield* reloaded.protocol.sessions("cosmos")).map(
            ({ topic }) => topic
          )
        ).toEqual(["cosmos-topic"]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("restores a session another tab does not know", () =>
    Effect.gen(function* () {
      const store = yield* makeWalletConnectTestStore();
      // Its client read the stored sessions before the other tab had one.
      const firstTab = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      yield* firstTab.protocol.connect(solanaProposal).pipe(Effect.forkScoped);
      yield* Queue.take(firstTab.modal.opened);
      const secondTab = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      const connecting = yield* secondTab.protocol
        .connect(solanaProposal)
        .pipe(Effect.forkScoped);
      yield* Queue.take(secondTab.modal.opened);
      secondTab.signClient.approve(
        walletConnectSession({
          topic: "second-tab-topic",
          namespace: "solana",
          accounts: [solanaAccount],
        })
      );
      yield* Fiber.join(connecting);

      expect(yield* firstTab.protocol.sessions("solana")).toEqual([]);

      const reloaded = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions: secondTab.signClient.state.sessions }),
        { store }
      );
      expect(
        (yield* reloaded.protocol.sessions("solana")).map(({ topic }) => topic)
      ).toEqual(["second-tab-topic"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("keeps another tab's owner when an earlier load was abandoned", () =>
    Effect.gen(function* () {
      const store = yield* makeWalletConnectTestStore({ mine: "solana" });
      const session = (topic: string) =>
        walletConnectSession({
          topic,
          namespace: "solana",
          accounts: [solanaAccount],
        });
      // The page's client read the stored sessions before the other tab's.
      const signClient = makeFakeSignClient({ sessions: [session("mine")] });
      const load = Promise.withResolvers<void>();
      const abandoned = yield* Scope.make();
      const { protocol } = yield* makeTestWalletConnect(signClient, {
        store,
        loadClient: Effect.promise(() => load.promise).pipe(
          Effect.as(signClient.client)
        ),
      }).pipe(Scope.provide(abandoned));
      const loading = yield* protocol
        .sessions("solana")
        .pipe(Effect.exit, Effect.forkScoped({ startImmediately: true }));
      yield* Scope.close(abandoned, Exit.void);
      load.resolve();
      yield* Fiber.join(loading);
      yield* store.owners.set(toTopic("other-tab"), {
        expiry: 4_102_444_800,
        namespace: "solana",
      });

      const mountedAgain = yield* makeTestWalletConnect(signClient, {
        store,
      });
      expect(yield* mountedAgain.protocol.sessions("solana")).toHaveLength(1);

      const otherTab = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions: [session("other-tab")] }),
        { store }
      );
      expect(
        (yield* otherTab.protocol.sessions("solana")).map(({ topic }) => topic)
      ).toEqual(["other-tab"]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("keeps the owner of a session its wallet extended", () =>
    Effect.gen(function* () {
      // Approved until 1970, then extended to 2100 by the wallet.
      const store = yield* makeWalletConnectTestStore({ topic: "solana" }, 1);
      const sessions = [
        walletConnectSession({
          topic: "topic",
          namespace: "solana",
          accounts: [solanaAccount],
        }),
      ];
      const page = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions }),
        { store }
      );
      expect(yield* page.protocol.sessions("solana")).toHaveLength(1);

      // Another tab's client, which does not know the session.
      const tab = yield* makeTestWalletConnect(makeFakeSignClient(), { store });
      expect(yield* tab.protocol.sessions("solana")).toEqual([]);

      const reloaded = yield* makeTestWalletConnect(
        makeFakeSignClient({ sessions }),
        { store }
      );
      expect(yield* reloaded.protocol.sessions("solana")).toHaveLength(1);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("stops loading the client once its sessions are gone", () =>
    Effect.gen(function* () {
      // The session expired while no page was open: the SDK dropped it.
      const store = yield* makeWalletConnectTestStore({ expired: "solana" }, 1);
      const returning = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      expect(yield* returning.protocol.sessions("solana")).toEqual([]);
      expect(returning.clientLoads()).toBe(1);

      const reloaded = yield* makeTestWalletConnect(makeFakeSignClient(), {
        store,
      });
      expect(yield* reloaded.protocol.sessions("solana")).toEqual([]);
      expect(reloaded.clientLoads()).toBe(0);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "reuses one SignClient across runtimes and ends only the closed runtime's subscriptions",
    () =>
      Effect.gen(function* () {
        const signClient = makeFakeSignClient({
          sessions: [
            walletConnectSession({
              topic: "solana-topic",
              namespace: "solana",
              accounts: [solanaAccount],
            }),
          ],
        });
        const store = yield* makeWalletConnectTestStore({
          "solana-topic": "solana",
        });
        let inits = 0;
        const loadClient = sharedSignClients(async () => {
          inits += 1;
          return signClient.client;
        })("test-prefix");

        let openListeners = 0;
        yield* Effect.gen(function* () {
          const first = yield* makeTestWalletConnect(signClient, {
            store,
            loadClient,
          });
          yield* first.protocol.sessions("solana");
          const listening = signClient.sessionListeners();
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => {
              openListeners = listening;
            })
          );
        }).pipe(Effect.scoped);
        const pageListeners = signClient.sessionListeners();
        expect(pageListeners).toBeLessThan(openListeners);

        const second = yield* makeTestWalletConnect(signClient, {
          store,
          loadClient,
        });

        expect(
          (yield* second.protocol.sessions("solana")).map(({ topic }) => topic)
        ).toEqual(["solana-topic"]);
        expect(inits).toBe(1);
        // One page keeps its own listeners once, not once per runtime.
        expect(signClient.sessionListeners()).toBe(openListeners);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live.each([
    {
      name: "keeps the selected account when the widget is mounted again",
      meanwhile: () => {},
      expected: [otherSolanaAccount],
    },
    {
      name: "follows the wallet while no widget is mounted",
      meanwhile: (signClient: FakeSignClient) =>
        signClient.changeAccounts("solana-topic", solanaChain, ["third"]),
      expected: [`${solanaChain}:third`],
    },
    {
      name: "drops the selected account once the wallet updates the session",
      meanwhile: (signClient: FakeSignClient) =>
        signClient.update(
          walletConnectSession({
            topic: "solana-topic",
            namespace: "solana",
            accounts: [solanaAccount],
          })
        ),
      expected: [solanaAccount],
    },
  ])("$name", ({ expected, meanwhile }) =>
    Effect.gen(function* () {
      const signClient = makeFakeSignClient({
        sessions: [
          walletConnectSession({
            topic: "solana-topic",
            namespace: "solana",
            accounts: [solanaAccount],
          }),
        ],
      });
      const store = yield* makeWalletConnectTestStore({
        "solana-topic": "solana",
      });
      yield* Effect.gen(function* () {
        const { protocol } = yield* makeTestWalletConnect(signClient, {
          store,
        });
        yield* protocol.sessions("solana");
        signClient.changeAccounts("solana-topic", solanaChain, ["other"]);
      }).pipe(Effect.scoped);
      meanwhile(signClient);

      const { protocol } = yield* makeTestWalletConnect(signClient, { store });

      expect(
        (yield* protocol.sessions("solana")).map(({ accounts }) => accounts)
      ).toEqual([expected]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("retries a failed SignClient init on the next load", () =>
    Effect.gen(function* () {
      const signClient = makeFakeSignClient();
      let inits = 0;
      const loadClient = sharedSignClients(async () => {
        inits += 1;
        if (inits === 1) throw new Error("relay unreachable");
        return signClient.client;
      })("test-prefix");

      expect((yield* Effect.flip(loadClient))._tag).toBe(
        "WalletIntegrationError"
      );
      expect(yield* loadClient).toBe(signClient.client);
      expect(yield* loadClient).toBe(signClient.client);
      expect(inits).toBe(2);
    })
  );

  it.live(
    "stops loading the client on later page loads once its last session ended",
    () =>
      Effect.gen(function* () {
        const store = yield* makeWalletConnectTestStore({
          "only-topic": "solana",
        });
        const firstPage = yield* makeTestWalletConnect(
          makeFakeSignClient({
            sessions: [
              walletConnectSession({
                topic: "only-topic",
                namespace: "solana",
                accounts: [solanaAccount],
              }),
            ],
          }),
          { store }
        );
        yield* firstPage.protocol.disconnect(toTopic("only-topic"));

        const reloaded = yield* makeTestWalletConnect(makeFakeSignClient(), {
          store,
        });

        expect(yield* reloaded.protocol.sessions("solana")).toEqual([]);
        expect(reloaded.clientLoads()).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("drops session accounts that are not CAIP-10 account ids", () =>
    Effect.gen(function* () {
      const { protocol } = yield* makeTestWalletConnect(
        makeFakeSignClient({
          sessions: [
            walletConnectSession({
              topic: "mixed-topic",
              namespace: "solana",
              accounts: [
                `${solanaChain}:`,
                "solana:missing-address",
                solanaAccount,
              ],
            }),
          ],
        })
      );

      expect(
        (yield* protocol.sessions("solana")).map(({ accounts }) => accounts)
      ).toEqual([[solanaAccount]]);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});
