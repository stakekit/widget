/** The host's `openHelp`: beside the Layout, and beside the notices. */
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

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

it("opens the help dialog after a rejected configuration", async () => {
  const widget = await mountYieldWidget({ language: "fr" });
  const dialog = () => widget.root.querySelector('[role="dialog"]');

  await widget.openHelp("getInTouch");
  await expect
    .poll(() => dialog()?.querySelector("h2")?.textContent)
    .toBe("Besoin d'aide ?");
  await userEvent.keyboard("{Escape}");
  await expect.poll(dialog).toBeNull();
  await widget.openHelp("getInTouch");
  await expect.poll(dialog).not.toBeNull();

  expect(ofType(widget.events, "yield-track")).toEqual([
    { event: "Help modal opened", properties: { modal: "Besoin d'aide ?" } },
    { event: "Help modal opened", properties: { modal: "Besoin d'aide ?" } },
  ]);
  expect(ofType(widget.events, "yield-config-warning")).toEqual([]);
});

it("warns where no help can open: a widget refused or off the page", async () => {
  const warning = {
    path: "openHelp",
    message: "this widget is not shown on the page, so no help opened",
  };
  await mountYieldWidget({ apiKey: "key" });
  const refused = await mountYieldWidget({ apiKey: "key" });

  await refused.openHelp("getInTouch");
  expect(ofType(refused.events, "yield-config-warning")).toEqual([warning]);

  await refused.unmount();
  await refused.openHelp("getInTouch");
  expect(ofType(refused.events, "yield-config-warning")).toEqual([
    warning,
    warning,
  ]);
});
