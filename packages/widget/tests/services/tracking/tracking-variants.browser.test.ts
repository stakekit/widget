import { afterEach, describe, expect, it } from "vitest";

import { initMixpanel } from "../../../src/services/tracking/tracking-variants.ts";

// Mixpanel keeps its session recordings in one IndexedDB database per origin,
// shared by every Mixpanel instance on the page, the host's included.
const recordingDb = "mixpanelBrowserDb";
const recordingRegistry = "mixpanelRecordingRegistry";

const request = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const withRegistry = async (
  change: (registry: IDBObjectStore) => IDBRequest
) => {
  const open = indexedDB.open(recordingDb, 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore("mixpanelRecordingEvents");
    open.result.createObjectStore(recordingRegistry);
  };
  const db = await request(open);
  await request(
    change(
      db
        .transaction(recordingRegistry, "readwrite")
        .objectStore(recordingRegistry)
    )
  );
  db.close();
};

/** What a host page's Mixpanel leaves behind after an expired recording. */
const seedExpiredHostRecording = () =>
  withRegistry((registry) =>
    registry.put(
      { tabId: "host-tab", maxExpires: 1, idleExpires: 1 },
      "host-replay"
    )
  );

const unhandledRejections = () => {
  const reasons: Array<unknown> = [];
  const listener = (event: PromiseRejectionEvent) => {
    event.preventDefault();
    reasons.push(event.reason);
  };
  window.addEventListener("unhandledrejection", listener);
  return {
    reasons,
    stop: () => window.removeEventListener("unhandledrejection", listener),
  };
};

describe("Mixpanel tracking", () => {
  // Mixpanel keeps the database open, which would block deleting it.
  afterEach(() => withRegistry((registry) => registry.clear()));

  it("starts on a page whose own Mixpanel left a recording behind", async () => {
    await seedExpiredHostRecording();
    const rejections = unhandledRejections();

    initMixpanel("widget-token");
    // A check that nothing rejects has no event to await, and Mixpanel has no
    // public signal for the end of its recording check, which reads IndexedDB
    // right after init.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    rejections.stop();

    expect(rejections.reasons).toEqual([]);
  });
});
