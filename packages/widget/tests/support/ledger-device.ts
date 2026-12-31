/**
 * A Ledger with its Tron app, over the WebHID API the wallet's SDK reaches a
 * device through. The SDK itself is real, its dialogs included.
 */

/** Ledger's USB vendor. */
const vendorId = 0x2c_97;
const succeeded = [0x90, 0x00];

/**
 * Plugs the device in; its account is `address`. It answers nothing until
 * `unlock`, and waits for `approve` when the SDK has it show the address.
 */
export const plugInLedger = (address: string) => {
  const unlocked = Promise.withResolvers<void>();
  const approved = Promise.withResolvers<void>();

  const device = Object.assign(new EventTarget(), {
    vendorId,
    productId: 0x10_11,
    open: async () => {},
    close: async () => {},
    sendReport: async (_reportId: number, frame: Uint8Array) => {
      // A frame is its channel, a tag, its sequence and the request's length;
      // the third byte of a request for the address asks to show it.
      const shows = frame[9] === 1;
      void (shows ? approved.promise : unlocked.promise).then(() => {
        const answer = [
          // No public key, which the SDK does not read.
          0,
          address.length,
          ...new TextEncoder().encode(address),
          ...succeeded,
        ];
        const report = new Uint8Array(64);
        report.set([...frame.subarray(0, 5), 0, answer.length, ...answer]);
        device.dispatchEvent(
          Object.assign(new Event("inputreport"), {
            data: new DataView(report.buffer),
          })
        );
      });
    },
  });

  Object.defineProperty(navigator, "hid", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      getDevices: async () => [device],
      requestDevice: async () => [device],
    }),
  });

  return {
    /** The user unlocks it and opens the Tron app. */
    unlock: () => unlocked.resolve(),
    /** The user confirms the address it shows. */
    approve: () => approved.resolve(),
    unplug: () => {
      Reflect.deleteProperty(navigator, "hid");
    },
  };
};
