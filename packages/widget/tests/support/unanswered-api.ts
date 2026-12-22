import { delay, http } from "msw";
import { afterAll, beforeAll } from "vitest";

import { network } from "../mocks/network.ts";

/**
 * Leaves every request of the test file unanswered, so the element's own
 * events are the only ones: WebKit reaches the real API, whose refusal of the
 * test's API key fails the wallets at a moment of its own.
 */
export const leaveApiUnanswered = () => {
  beforeAll(() => {
    network.enable();
    network.use(http.all("*", () => delay("infinite")));
  });
  afterAll(() => {
    network.resetHandlers();
    network.disable();
  });
};
