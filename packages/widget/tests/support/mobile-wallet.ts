/**
 * An Android wallet app that speaks the Mobile Wallet Adapter protocol, over
 * the page globals its SDK reaches an app through: an intent URL, then a local
 * WebSocket.
 */
import { vi } from "vitest";

import { makeAnswer } from "./wallet-sdk-fakes.ts";

type Bytes = Uint8Array<ArrayBuffer>;

const curve = { name: "ECDH", namedCurve: "P-256" } as const;
/** An uncompressed P-256 point, which opens both hello messages. */
const publicKeyLength = 65;

const toBase64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");

const deriveSessionKey = async (
  association: Bytes,
  dappKey: Bytes,
  privateKey: CryptoKey
) => {
  const secret = await crypto.subtle.deriveBits(
    {
      name: "ECDH",
      public: await crypto.subtle.importKey("raw", dappKey, curve, false, []),
    },
    privateKey,
    256
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: association,
      info: new Uint8Array(),
    },
    await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]),
    { name: "AES-GCM", length: 128 },
    false,
    ["encrypt", "decrypt"]
  );
};

const cipher = (sequence: Bytes, iv: Bytes) => ({
  name: "AES-GCM",
  iv,
  additionalData: sequence,
  tagLength: 128,
});

/** Installs the app for `account`; `stubPage` removes its globals. */
export const installMobileWallet = ({
  account,
  signature,
}: {
  readonly account: Uint8Array;
  readonly signature: Uint8Array;
}) => {
  const access = makeAnswer();
  const answer = makeAnswer();
  let association: Bytes = new Uint8Array();
  let authorized = true;
  const authorization = {
    auth_token: "token",
    accounts: [{ address: toBase64(account) }],
  };

  const handle = async (method: string): Promise<unknown> => {
    switch (method) {
      case "get_capabilities":
        return {
          supports_sign_and_send_transactions: true,
          supported_transaction_versions: ["legacy", 0],
        };
      case "authorize":
        return access.give(authorization);
      case "reauthorize":
        if (authorized) return authorization;
        throw Object.assign(new Error("auth_token not valid"), { code: -1 });
      case "sign_and_send_transactions":
        return answer.give({ signatures: [toBase64(signature)] });
      default:
        throw new Error(`Unexpected method ${method}`);
    }
  };

  class WalletSocket extends EventTarget {
    private key: CryptoKey | undefined;
    private replies = Promise.resolve();
    private sequence = 0;

    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event("open")));
    }

    close() {}

    send(message: Bytes) {
      this.replies = this.replies.then(() =>
        this.key ? this.respond(this.key, message) : this.greet(message)
      );
    }

    private deliver(bytes: Bytes) {
      this.dispatchEvent(
        Object.assign(new Event("message"), { data: new Blob([bytes]) })
      );
    }

    private async greet(hello: Bytes) {
      const keys = await crypto.subtle.generateKey(curve, false, [
        "deriveBits",
      ]);
      this.key = await deriveSessionKey(
        association,
        hello.slice(0, publicKeyLength),
        keys.privateKey
      );
      this.deliver(
        new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey))
      );
    }

    private async respond(key: CryptoKey, message: Bytes) {
      const plaintext = await crypto.subtle.decrypt(
        cipher(message.slice(0, 4), message.slice(4, 16)),
        key,
        message.slice(16)
      );
      const { id, method } = JSON.parse(
        new TextDecoder().decode(plaintext)
      ) as { id: number; method: string };
      const reply = await handle(method).then(
        (result) => ({ id, jsonrpc: "2.0", result }),
        ({ code = -32_000, message }: { code?: number; message: string }) => ({
          id,
          jsonrpc: "2.0",
          error: { code, message },
        })
      );
      this.sequence += 1;
      const sequence = new Uint8Array(4);
      new DataView(sequence.buffer).setUint32(0, this.sequence);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        cipher(sequence, iv),
        key,
        new TextEncoder().encode(JSON.stringify(reply))
      );
      this.deliver(
        new Uint8Array([...sequence, ...iv, ...new Uint8Array(encrypted)])
      );
    }
  }

  vi.stubGlobal("WebSocket", WalletSocket);
  vi.stubGlobal("navigator", {
    userAgent: "Mozilla/5.0 (Linux; Android 16) Chrome/140.0.0.0 Mobile",
    permissions: { query: async () => ({ state: "granted" }) },
  });
  // The SDK's spinner, which these tests do not show.
  vi.stubGlobal("customElements", { get: () => true });
  Object.assign(document, {
    body: { appendChild: () => {} },
    createElement: () => ({ remove: () => {} }),
  });
  Object.assign(window, {
    isSecureContext: true,
    setTimeout,
    clearTimeout,
    location: {
      hostname: "host.test",
      assign: (intent: URL) => {
        const key = intent.searchParams.get("association") ?? "";
        association = new Uint8Array(
          Buffer.from(key.replaceAll(".", "="), "base64url")
        );
        // The page loses focus to the app it opened.
        window.dispatchEvent(new Event("blur"));
      },
    },
  });

  return {
    access,
    answer,
    /** The user removes the site in the app, which tells no page about it. */
    revoke: () => {
      authorized = false;
    },
  };
};
