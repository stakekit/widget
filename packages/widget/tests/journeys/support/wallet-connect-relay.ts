/**
 * WalletConnect offline: a stand-in for the WalletConnect relay, its Verify
 * server and the AppKit API, so the Widget's real WalletConnect wallets and
 * AppKit modal run without the network. The relay accepts every subscription and publish and
 * never delivers a message, so a pairing stays pending until the user closes
 * AppKit.
 */
import { WebSocketInterceptor } from "@mswjs/interceptors/WebSocket";
import { HttpResponse, http } from "msw";
import { onTestFinished } from "vitest";

import type { TestWorker } from "./test-extend.ts";

type RelayRequest = {
  readonly id: number;
  readonly method: string;
  readonly params?: { readonly topics?: ReadonlyArray<string> };
};

/** What the relay answers each JSON-RPC method with (`irn_*`, `wc_*`). */
const relayResult = ({ id, method, params }: RelayRequest): unknown => {
  if (method.endsWith("_batchSubscribe")) {
    return (params?.topics ?? []).map((topic) => `subscription-${topic}`);
  }
  if (method.endsWith("_subscribe")) return `subscription-${id}`;
  if (method.endsWith("_batchFetchMessages")) {
    return { messages: [], hasMore: false };
  }
  return true;
};

const base64Url = (text: string) =>
  new TextEncoder()
    .encode(text)
    .toBase64({ alphabet: "base64url", omitPadding: true });

/**
 * Answers WalletConnect Verify. Before each pairing the SDK loads a hidden
 * Verify iframe and waits for its message. An iframe that cannot load reports
 * no error, so unanswered, every pairing waits out the SDK's 5 seconds.
 */
const answerVerify = () => {
  const observer = new MutationObserver((records) => {
    for (const node of records.flatMap(({ addedNodes }) => [...addedNodes])) {
      if (!(node instanceof HTMLIFrameElement)) continue;
      const url = new URL(node.src, window.location.href);
      if (url.hostname !== "verify.walletconnect.org") continue;
      // The SDK reads the attestation's ID and leaves its signature unchecked.
      const attestation = [
        { alg: "ES256", typ: "JWT" },
        { id: url.searchParams.get("id") },
        "signature",
      ]
        .map((part) => base64Url(JSON.stringify(part)))
        .join(".");
      window.postMessage(
        JSON.stringify({ type: "verify_attestation", attestation })
      );
    }
  });
  observer.observe(document.body, { childList: true });
  onTestFinished(() => observer.disconnect());
};

/** Serves the relay, Verify and AppKit's API until the test ends. */
export const serveWalletConnectOffline = (worker: TestWorker) => {
  const relayMethods: Array<string> = [];
  const interceptor = new WebSocketInterceptor();
  interceptor.on("connection", ({ client }) => {
    if (!client.url.hostname.startsWith("relay.walletconnect.")) return;
    client.addEventListener("message", (event) => {
      // The WalletConnect relay protocol is JSON text frames only.
      if (typeof event.data !== "string") return;
      const request = JSON.parse(event.data) as RelayRequest;
      relayMethods.push(request.method);
      client.send(
        JSON.stringify({
          id: request.id,
          jsonrpc: "2.0",
          result: relayResult(request),
        })
      );
    });
  });
  interceptor.apply();
  onTestFinished(() => interceptor.dispose());
  answerVerify();

  worker.use(
    http.get("https://api.web3modal.org/getWallets", () =>
      HttpResponse.json({ count: 0, data: [] })
    ),
    http.get("https://api.web3modal.org/getAnalyticsConfig", () =>
      HttpResponse.json({ isAnalyticsEnabled: false })
    ),
    http.get("https://api.web3modal.org/appkit/v1/project-limits", () =>
      HttpResponse.json({
        tier: "starter",
        isAboveRpcLimit: false,
        isAboveMauLimit: false,
      })
    )
  );

  return { relayMethods };
};
