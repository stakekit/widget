/**
 * The host's `openHelp`. The API answers, so the Widget shows its Layout,
 * beside which the help dialog opens; without it the under-maintenance
 * notice replaces the Layout at a moment that differs per engine.
 */
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";

import { network } from "../../mocks/network.ts";
import {
  mountYieldWidget,
  type RecordedEvent,
} from "../../support/mount-yield-widget.ts";

beforeAll(() => {
  network.enable();
});

afterAll(() => {
  network.disable();
});

afterEach(() => {
  document.body.replaceChildren();
});

const ofType = <K extends RecordedEvent["type"]>(
  events: ReadonlyArray<RecordedEvent>,
  type: K
) =>
  events.flatMap((event) =>
    event.type === type
      ? [event.detail as Extract<RecordedEvent, { type: K }>["detail"]]
      : []
  );

it("opens the help dialog for each help topic and warns on another", async () => {
  const widget = await mountYieldWidget({ apiKey: "key" });

  await widget.openHelp("getInTouch");
  await widget.openHelp("whatIsStakeKit");
  await widget.openHelp("faq" as "getInTouch");

  expect(ofType(widget.events, "yield-config-warning")).toEqual([
    {
      path: "openHelp",
      message: "faq is not a help topic: use getInTouch or whatIsStakeKit",
    },
  ]);
  // Each accepted topic opens its dialog, which records "Help modal opened"
  // as it opens: possibly after the warning, which is sent at once.
  await expect
    .poll(() => ofType(widget.events, "yield-track"))
    .toEqual([
      { event: "Help modal opened", properties: { modal: "Need help?" } },
      {
        event: "Help modal opened",
        properties: { modal: "What is Yield.xyz?" },
      },
    ]);
});
