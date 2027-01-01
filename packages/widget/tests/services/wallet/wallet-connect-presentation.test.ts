import { describe, expect, it } from "@effect/vitest";
import {
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Predicate,
  Queue,
  Scope,
  Stream,
} from "effect";
import { afterEach, vi } from "vitest";

import { pageStorage } from "../../../src/services/persistence/page-storage.ts";
import { openDeepLink } from "../../../src/services/wallet/internal/platform/wallet-connect-deep-link.ts";
import { walletConnectPageClients } from "../../../src/services/wallet/internal/platform/wallet-connect-page-clients.ts";
import {
  makeWalletConnectConnection,
  makeWalletConnectPresentation,
  type WalletConnectModal,
  WalletConnectPresentationPlatform,
} from "../../../src/services/wallet/internal/platform/wallet-connect-presentation.ts";
import { WalletIntegrationError } from "../../../src/services/wallet/wallet-errors.ts";
import { WalletModal } from "../../../src/services/wallet/wallet-modal.ts";

const uri = "wc:proposal@2?relay-protocol=irn&symKey=0123456789abcdef";

/** Where the SDK looks for the app to reopen on each request. */
const choiceKey = "WALLETCONNECT_DEEPLINK_CHOICE";

describe("The wallet app a session's requests reopen", () => {
  afterEach(() => {
    pageStorage().removeItem(choiceKey);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** AppKit, storing the wallet picked in its dialog as it closes. */
  const makeModal = Effect.gen(function* () {
    const opened = yield* Queue.unbounded<string>();
    const state: { picked: string | undefined } = { picked: undefined };
    const listeners = new Set<(state: unknown) => void>();
    const modal: WalletConnectModal = {
      open: async ({ uri }) => {
        listeners.forEach((listener) => listener({ open: true }));
        Queue.offerUnsafe(opened, uri);
      },
      close: async () => {
        listeners.forEach((listener) => listener({ open: false }));
        if (state.picked)
          pageStorage().setItem(
            choiceKey,
            JSON.stringify({ href: state.picked, name: "Picked" })
          );
      },
      resetWcConnection: () => {
        state.picked = undefined;
        pageStorage().removeItem(choiceKey);
      },
      subscribeState: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    };
    const presentation = yield* makeWalletConnectPresentation(
      Effect.succeed(modal),
      () => {}
    );
    /** Shows a pairing, in which the user may pick a wallet. */
    const show = Effect.fnUntraced(function* (
      picked: string | undefined,
      app?: { readonly name: string; readonly href: string }
    ) {
      const approval = Promise.withResolvers<string>();
      const connecting = yield* presentation
        .connect({
          connection: makeWalletConnectConnection(
            Effect.promise(() => approval.promise)
          ),
          subscribeUri: (publish) => Effect.sync(() => publish(uri)),
          ...(app && { app: () => app }),
        })
        .pipe(Effect.forkScoped({ startImmediately: true }));
      yield* Queue.take(opened);
      state.picked = picked;
      return {
        approve: Effect.suspend(() => {
          approval.resolve("approved");
          return Fiber.join(connecting);
        }),
        cancel: Effect.suspend(() => {
          listeners.forEach((listener) => listener({ open: false }));
          return Effect.flip(Fiber.join(connecting));
        }),
      };
    });
    return { show };
  });

  const reopened = () => pageStorage().getItem(choiceKey);
  const metaMask = { name: "MetaMask", href: "https://metamask.app.link/" };

  it.live("is the one picked, once it approved", () =>
    Effect.gen(function* () {
      const { show } = yield* makeModal;

      yield* (yield* show("phantom://")).approve;
      expect(reopened()).toContain("phantom://");

      // The connected wallet keeps its app when another one is not connected.
      yield* (yield* show("rainbow://")).cancel;
      expect(reopened()).toContain("phantom://");

      // A code scanned with another device leaves no app to open here.
      yield* (yield* show(undefined)).approve;
      expect(reopened()).toBeNull();

      yield* (yield* show("rainbow://")).cancel;
      expect(reopened()).toBeNull();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("is the one the wallet's own link opened", () =>
    Effect.gen(function* () {
      vi.stubGlobal("window", { parent: globalThis });
      const { show } = yield* makeModal;

      // In an iframe the SDK would open a website over the host's page.
      yield* (yield* show(undefined, metaMask)).approve;
      expect(reopened()).toBeNull();

      const page = {};
      vi.stubGlobal("window", Object.assign(page, { parent: page }));
      yield* (yield* show(undefined, metaMask)).approve;
      expect(reopened()).toBe(JSON.stringify(metaMask));
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

describe("The page's AppKit", () => {
  afterEach(() => {
    pageStorage().removeItem(choiceKey);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /**
   * The presentation over a fake of the page's AppKit. `defined` is whether
   * the page has a modal element before it, `draws` whether that element
   * shows this AppKit once it is open.
   */
  const presentOnPage = Effect.fnUntraced(function* ({
    defined,
    draws,
  }: {
    readonly defined: boolean;
    readonly draws: boolean;
  }) {
    const opened = yield* Queue.unbounded<string>();
    const listeners = new Set<(state: unknown) => void>();
    const state = { closes: 0 };
    const report = (open: boolean) =>
      listeners.forEach((listener) => listener({ open }));
    const appKit = {
      getCaipNetwork: () => undefined,
      open: async (options: { readonly uri: string }) => {
        report(true);
        Queue.offerUnsafe(opened, options.uri);
      },
      close: async () => {
        state.closes += 1;
        report(false);
      },
      // As AppKit's own, which forgets the wallet picked last.
      resetWcConnection: () => pageStorage().removeItem(choiceKey),
      subscribeState: (listener: (state: unknown) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    vi.spyOn(walletConnectPageClients, "appKit").mockResolvedValue(
      appKit as never
    );
    vi.stubGlobal("customElements", {
      get: () => (defined ? Object : undefined),
    });
    vi.stubGlobal("document", {
      querySelector: () => ({
        classList: { contains: () => draws },
        isConnected: true,
        style: {},
      }),
    });
    const presentation = yield* WalletConnectPresentationPlatform.pipe(
      Effect.flatMap(({ make }) => make),
      Effect.provide(
        yield* Layer.build(WalletConnectPresentationPlatform.layer)
      )
    );
    return { opened, presentation, report, state };
  });

  it.live.each([
    ["defined the modal first", { defined: true, draws: false }, 0],
    [
      "defined the modal while the widget's loaded",
      { defined: false, draws: false },
      1,
    ],
  ] as const)(
    "shows the pairing link in the open picker when the host's AppKit %s",
    ([, page, closes]) =>
      Effect.gen(function* () {
        const walletModal = yield* WalletModal;
        yield* walletModal.openConnect;
        const { presentation, state } = yield* presentOnPage(page);
        const approval = Promise.withResolvers<string>();
        const connecting = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(
              Effect.promise(() => approval.promise)
            ),
            subscribeUri: (publish) => Effect.sync(() => publish(uri)),
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));

        expect(
          yield* walletModal.pairingLink.changes.pipe(
            Stream.filter(Predicate.isNotUndefined),
            Stream.runHead
          )
        ).toEqual(Option.some(uri));
        // What AppKit reports of a modal nobody sees hides nothing.
        yield* Effect.sleep(10);
        expect(yield* walletModal.presentationOpen.current).toBe(false);
        expect(yield* walletModal.connectOpen.current).toBe(true);

        approval.resolve("approved");
        expect(yield* Fiber.join(connecting)).toBe("approved");
        expect(yield* walletModal.pairingLink.current).toBeUndefined();
        // AppKit's own close loads its elements into the host's page.
        expect(state.closes).toBe(closes);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("takes the pairing link back when the picker opens anew", () =>
    Effect.gen(function* () {
      const walletModal = yield* WalletModal;
      yield* walletModal.openConnect;
      const { presentation } = yield* presentOnPage({
        defined: true,
        draws: false,
      });
      const connecting = yield* presentation
        .connect({
          connection: makeWalletConnectConnection(Effect.never),
          subscribeUri: (publish) => Effect.sync(() => publish(uri)),
        })
        .pipe(Effect.forkScoped({ startImmediately: true }));
      yield* walletModal.pairingLink.changes.pipe(
        Stream.filter(Predicate.isNotUndefined),
        Stream.runHead
      );

      yield* walletModal.openConnect;

      expect(yield* Effect.flip(Fiber.join(connecting))).toMatchObject({
        operation: "wallet-connect-cancelled",
        cause: { code: 4001 },
      });
      expect(yield* walletModal.pairingLink.current).toBeUndefined();
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "keeps the connected wallet's app when the first pairing after a reload is cancelled",
    () =>
      Effect.gen(function* () {
        const { opened, presentation, report } = yield* presentOnPage({
          defined: false,
          draws: true,
        });
        pageStorage().setItem(choiceKey, "the connected wallet's app");

        const connecting = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(Effect.never),
            subscribeUri: (publish) => Effect.sync(() => publish(uri)),
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        yield* Queue.take(opened);
        report(false);
        yield* Effect.flip(Fiber.join(connecting));

        expect(pageStorage().getItem(choiceKey)).toBe(
          "the connected wallet's app"
        );
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});

describe("Opening a wallet's deep link", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const web = "https://metamask.app.link/wc?uri=pairing";
  const app = "ledgerlive://wc?uri=pairing";
  const navigations = (link: string, iframe: boolean) => {
    const opened: Array<string> = [];
    const page = {
      location: { assign: (url: string) => opened.push(`_self ${url}`) },
      open: (url: string, target: string) => opened.push(`${target} ${url}`),
    };
    vi.stubGlobal(
      "window",
      Object.assign(page, { parent: iframe ? globalThis : page })
    );
    openDeepLink(link);
    return opened;
  };

  it("keeps the page when it is a web address", () => {
    expect(navigations(web, false)).toEqual([`_blank ${web}`]);
    expect(navigations(web, true)).toEqual([`_blank ${web}`]);
  });

  it("opens an app from the page or from an iframe in it", () => {
    expect(navigations(app, false)).toEqual([`_self ${app}`]);
    expect(navigations(app, true)).toEqual([`_top ${app}`]);
  });
});

describe("WalletConnect presentation", () => {
  it.live(
    "closes an in-flight QR handoff and ignores late URIs after scope disposal",
    () =>
      Effect.gen(function* () {
        const scope = yield* Scope.make();
        const opening = Promise.withResolvers<void>();
        const opened = Promise.withResolvers<void>();
        const listeners = new Set<(state: { open: boolean }) => void>();
        const visible: { uri: string | undefined } = { uri: undefined };
        const callbacks: Array<(uri: string) => void> = [];
        const subscription = { active: false };
        const modal: WalletConnectModal = {
          open: async ({ uri }) => {
            opened.resolve();
            await opening.promise;
            visible.uri = uri;
            listeners.forEach((listener) => listener({ open: true }));
          },
          close: async () => {
            visible.uri = undefined;
            listeners.forEach((listener) => listener({ open: false }));
          },
          resetWcConnection: () => {},
          subscribeState: (listener) => {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
        };
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          () => {}
        ).pipe(Effect.provideService(Scope.Scope, scope));
        const subscribeUri = (publish: (uri: string) => void) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              subscription.active = true;
              callbacks.push(publish);
              publish(uri);
            }),
            () =>
              Effect.sync(() => {
                subscription.active = false;
              })
          );
        yield* presentation
          .connect({
            connection: makeWalletConnectConnection(Effect.never),
            subscribeUri,
          })
          .pipe(Effect.forkIn(scope, { startImmediately: true }));
        yield* Effect.promise(() => opened.promise);

        const disposal = yield* Scope.close(scope, Exit.void).pipe(
          Effect.forkChild({ startImmediately: true })
        );
        opening.resolve();
        yield* Fiber.join(disposal);
        callbacks.forEach((emit) => emit("wc:late-proposal@2"));
        yield* Effect.yieldNow;

        expect(visible.uri).toBeUndefined();
        expect(subscription.active).toBe(false);
        expect(listeners.size).toBe(0);
        expect(
          yield* Effect.flip(
            presentation.connect({
              connection: makeWalletConnectConnection(Effect.never),
              subscribeUri: (publish) => Effect.sync(() => publish(uri)),
            })
          )
        ).toMatchObject({
          _tag: "WalletIntegrationError",
          operation: "wallet-connect-disposed",
        });
      }).pipe(Effect.provide(WalletModal.layer))
  );

  it.live(
    "reports closing the QR dialog as user rejection and releases presentation state",
    () =>
      Effect.gen(function* () {
        const opened = Promise.withResolvers<void>();
        const state: {
          visible: boolean;
          listener: ((state: { open: boolean }) => void) | undefined;
        } = { visible: false, listener: undefined };
        const modal: WalletConnectModal = {
          open: async () => {
            state.visible = true;
            state.listener?.({ open: true });
            opened.resolve();
          },
          close: async () => {
            state.visible = false;
            state.listener?.({ open: false });
          },
          resetWcConnection: () => {},
          subscribeState: (listener) => {
            state.listener = listener;
            return () => {
              state.listener = undefined;
            };
          },
        };
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          () => {}
        );
        const connection = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(Effect.never),
            subscribeUri: (publish) => Effect.sync(() => publish(uri)),
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        yield* Effect.promise(() => opened.promise);

        state.visible = false;
        state.listener?.({ open: false });
        expect(yield* Effect.flip(Fiber.join(connection))).toMatchObject({
          _tag: "WalletIntegrationError",
          operation: "wallet-connect-cancelled",
          cause: { name: "UserRejectedRequestError", code: 4001 },
        });
        expect(state.visible).toBe(false);
        expect(state.listener).toBeUndefined();
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "resumes a dismissed SDK approval without letting its late completion disconnect the retry",
    () =>
      Effect.gen(function* () {
        const firstApproval = Promise.withResolvers<string>();
        const nextApproval = Promise.withResolvers<string>();
        const opened = yield* Queue.unbounded<string>();
        const listeners = new Set<(state: { open: boolean }) => void>();
        let emitUri: ((value: string) => void) | undefined;
        let sdkStarts = 0;
        let session: string | undefined;
        let disconnects = 0;
        const modal: WalletConnectModal = {
          open: async ({ uri }) => {
            listeners.forEach((listener) => listener({ open: true }));
            Queue.offerUnsafe(opened, uri);
          },
          close: async () => {
            listeners.forEach((listener) => listener({ open: false }));
          },
          resetWcConnection: () => {},
          subscribeState: (listener) => {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
        };
        const deepLinks: Array<string> = [];
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          (url) => {
            deepLinks.push(url);
          }
        );
        const connection = makeWalletConnectConnection(
          Effect.tryPromise({
            try: async (signal) => {
              sdkStarts++;
              emitUri?.(sdkStarts === 1 ? uri : "wc:next-proposal@2");
              const approved = await (sdkStarts === 1
                ? firstApproval.promise
                : nextApproval.promise);
              session = approved;
              if (signal.aborted) {
                disconnects++;
                session = undefined;
              }
              return approved;
            },
            catch: (cause) =>
              new WalletIntegrationError({
                cause,
                message: "SDK approval failed",
                operation: "test-connect",
              }),
          })
        );
        const subscribeUri = (publish: (uri: string) => void) =>
          Effect.acquireRelease(
            Effect.promise(async () => {
              await Promise.resolve();
              emitUri = publish;
            }),
            () =>
              Effect.sync(() => {
                emitUri = undefined;
              })
          );
        const first = yield* presentation
          .connect({ connection, subscribeUri })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        expect(yield* Queue.take(opened)).toBe(uri);
        listeners.forEach((listener) => listener({ open: false }));
        expect(yield* Effect.flip(Fiber.join(first))).toMatchObject({
          cause: { code: 4001 },
        });

        const retry = yield* presentation
          .connect({
            connection,
            subscribeUri,
            deepLink: (value) => `wallet://wc?uri=${value}`,
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        expect(yield* Queue.take(opened)).toBe(uri);
        expect(deepLinks).toEqual([`wallet://wc?uri=${uri}`]);
        expect(sdkStarts).toBe(1);
        firstApproval.resolve("resumed-session");
        expect(yield* Fiber.join(retry)).toBe("resumed-session");
        expect(session).toBe("resumed-session");
        expect(disconnects).toBe(0);
        expect(emitUri).toBeUndefined();

        const next = yield* presentation
          .connect({ connection, subscribeUri })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        expect(yield* Queue.take(opened)).toBe("wc:next-proposal@2");
        nextApproval.resolve("new-session");
        expect(yield* Fiber.join(next)).toBe("new-session");
        expect(session).toBe("new-session");
        expect(disconnects).toBe(0);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live("retries a transient modal load failure", () =>
    Effect.gen(function* () {
      const approval = Promise.withResolvers<string>();
      let loads = 0;
      const modal: WalletConnectModal = {
        open: async () => {
          approval.resolve("approved");
        },
        close: async () => {},
        resetWcConnection: () => {},
        subscribeState: () => () => {},
      };
      const presentation = yield* makeWalletConnectPresentation(
        Effect.suspend(() => {
          loads++;
          return loads === 1
            ? Effect.fail(
                new WalletIntegrationError({
                  message: "Temporary import failure",
                  operation: "wallet-connect-load",
                })
              )
            : Effect.succeed(modal);
        }),
        () => {}
      );
      const connection = makeWalletConnectConnection(
        Effect.tryPromise({
          try: () => approval.promise,
          catch: (cause) =>
            new WalletIntegrationError({
              cause,
              message: "Approval failed",
              operation: "test-connect",
            }),
        })
      );
      const input = {
        connection,
        subscribeUri: (publish: (uri: string) => void) =>
          Effect.sync(() => publish(uri)),
      };
      expect(yield* Effect.flip(presentation.connect(input))).toMatchObject({
        operation: "wallet-connect-load",
      });
      expect(yield* presentation.connect(input)).toBe("approved");
      expect(loads).toBe(2);
    }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "deep links each distinct pairing URI once and ignores malformed modal state",
    () =>
      Effect.gen(function* () {
        const approval = Promise.withResolvers<string>();
        const opened = yield* Queue.unbounded<string>();
        const deepLinks: Array<string> = [];
        const listeners = new Set<(state: unknown) => void>();
        let publishUri: ((uri: string) => void) | undefined;
        const modal: WalletConnectModal = {
          open: async ({ uri }) => {
            listeners.forEach((listener) => listener({ open: true }));
            Queue.offerUnsafe(opened, uri);
          },
          close: async () => {},
          resetWcConnection: () => {},
          subscribeState: (listener) => {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
        };
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          (url) => {
            deepLinks.push(url);
          }
        );
        const connecting = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(
              Effect.promise(() => approval.promise)
            ),
            subscribeUri: (publish) =>
              Effect.sync(() => {
                publishUri = publish;
                publish(uri);
              }),
            deepLink: (value) => `wallet://wc?uri=${value}`,
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        expect(yield* Queue.take(opened)).toBe(uri);
        for (const state of [undefined, null, { open: "false" }, {}]) {
          listeners.forEach((listener) => listener(state));
        }
        publishUri?.(uri);
        publishUri?.("wc:refreshed-proposal@2");
        expect(yield* Queue.take(opened)).toBe("wc:refreshed-proposal@2");
        approval.resolve("approved");

        expect(yield* Fiber.join(connecting)).toBe("approved");
        expect(deepLinks).toEqual([
          `wallet://wc?uri=${uri}`,
          "wallet://wc?uri=wc:refreshed-proposal@2",
        ]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "cancels a QR handoff when its picker opening ends and ignores its later URIs",
    () =>
      Effect.gen(function* () {
        const opened = yield* Queue.unbounded<string>();
        const deepLinks: Array<string> = [];
        const listeners = new Set<(state: unknown) => void>();
        const modal: WalletConnectModal = {
          open: async ({ uri }) => {
            listeners.forEach((listener) => listener({ open: true }));
            Queue.offerUnsafe(opened, uri);
          },
          close: async () => {
            listeners.forEach((listener) => listener({ open: false }));
          },
          resetWcConnection: () => {},
          subscribeState: (listener) => {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
        };
        const walletModal = yield* WalletModal;
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          (url) => {
            deepLinks.push(url);
          }
        );
        let publishUri: ((uri: string) => void) | undefined;
        yield* walletModal.openConnect;
        const connecting = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(Effect.never),
            subscribeUri: (publish) =>
              Effect.sync(() => {
                publishUri = publish;
                publish(uri);
              }),
            deepLink: (value) => `wallet://wc?uri=${value}`,
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        expect(yield* Queue.take(opened)).toBe(uri);
        expect(yield* walletModal.presentationOpen.current).toBe(true);

        yield* walletModal.openConnect;
        expect(yield* walletModal.presentationOpen.current).toBe(false);
        expect(yield* Effect.flip(Fiber.join(connecting))).toMatchObject({
          operation: "wallet-connect-cancelled",
          cause: { code: 4001 },
        });
        expect(listeners.size).toBe(0);

        publishUri?.("wc:late-proposal@2");
        yield* Effect.sleep(10);
        expect(Option.isNone(yield* Queue.poll(opened))).toBe(true);
        expect(deepLinks).toEqual([`wallet://wc?uri=${uri}`]);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );

  it.live(
    "never presents or deep links a handoff whose picker opening ended first",
    () =>
      Effect.gen(function* () {
        const opened: Array<string> = [];
        const deepLinks: Array<string> = [];
        const modal: WalletConnectModal = {
          open: async ({ uri }) => {
            opened.push(uri);
          },
          close: async () => {},
          resetWcConnection: () => {},
          subscribeState: () => () => {},
        };
        const walletModal = yield* WalletModal;
        const presentation = yield* makeWalletConnectPresentation(
          Effect.succeed(modal),
          (url) => {
            deepLinks.push(url);
          }
        );
        let publishUri: ((uri: string) => void) | undefined;
        yield* walletModal.openConnect;
        const connecting = yield* presentation
          .connect({
            connection: makeWalletConnectConnection(Effect.never),
            subscribeUri: (publish) =>
              Effect.sync(() => {
                publishUri = publish;
              }),
            deepLink: (value) => `wallet://wc?uri=${value}`,
          })
          .pipe(Effect.forkScoped({ startImmediately: true }));
        yield* Effect.yieldNow;

        yield* walletModal.connectOpen.set(false);
        publishUri?.(uri);
        expect(yield* Effect.flip(Fiber.join(connecting))).toMatchObject({
          operation: "wallet-connect-cancelled",
        });
        yield* Effect.sleep(10);
        expect(opened).toEqual([]);
        expect(deepLinks).toEqual([]);
        expect(yield* walletModal.presentationOpen.current).toBe(false);
      }).pipe(Effect.scoped, Effect.provide(WalletModal.layer))
  );
});
