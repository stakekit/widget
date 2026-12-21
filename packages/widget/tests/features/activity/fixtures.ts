import { Effect } from "effect";

import type { WidgetInstanceShare } from "../../../src/features/widget-instance/index.ts";
import { instanceShare } from "../../support/instance-share.ts";

/** What a Widget Instance shares when `address`'s host tracks its requests. */
export const trackingInstanceShare = (address: string) =>
  Effect.map(instanceShare(), (share): WidgetInstanceShare => ({
    ...share,
    configuration: {
      ...share.configuration,
      externalProviders: {
        type: "generic",
        borrow: false,
        currentAddress: address,
        supportedChainIds: [1],
        provider: {
          signMessage: async () => ({ type: "cancelled" }),
          switchChain: async () => undefined,
          sendTransaction: async () => ({ type: "cancelled" }),
          getTransactionStatus: async () => ({ status: "approved" }),
        },
      },
    },
  }));
