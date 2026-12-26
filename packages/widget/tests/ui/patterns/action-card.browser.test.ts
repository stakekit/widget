import { expect, it } from "@effect/vitest";
import { Effect } from "effect";

import { ActionCardCases } from "../../../src/ui/patterns/action-card.cases.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

it.live("moves withdrawal actions below the balance before stacking them", () =>
  Effect.gen(function* () {
    const root = yield* mountCase(ActionCardCases.withdrawalOptions);
    const balance = byRole(root, "strong", "0.01 USDC");
    const request = byRole(root, "button", "Request withdrawal");
    const instant = byRole(root, "button", "Instant withdraw");
    const resize = (width: number) => {
      root.style.width = `${width}px`;
      expect(balance.getClientRects()).toHaveLength(1);
      expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
      return {
        amount: balance.getBoundingClientRect(),
        first: request.getBoundingClientRect(),
        second: instant.getBoundingClientRect(),
      };
    };

    const wide = resize(560);
    expect(wide.first.left).toBeGreaterThan(wide.amount.right);
    expect(wide.first.top).toBeLessThan(wide.amount.bottom);
    expect(wide.second.top).toBe(wide.first.top);

    const grouped = resize(410);
    expect(grouped.first.top).toBeGreaterThan(grouped.amount.bottom);
    expect(grouped.first.left).toBe(grouped.amount.left);
    expect(grouped.second.top).toBe(grouped.first.top);
    expect(root.getBoundingClientRect().right - grouped.second.right).toBe(
      grouped.amount.left - root.getBoundingClientRect().left
    );

    // System fonts differ across hosts. Give the whole card the width the
    // buttons used side by side: after card padding, only one fits per row.
    const stacked = resize(wide.second.right - wide.first.left);
    expect(stacked.first.top).toBeGreaterThan(stacked.amount.bottom);
    expect(stacked.second.top).toBeGreaterThan(stacked.first.bottom);
    // Each small button has a centered 44px touch target.
    expect(stacked.second.top - stacked.first.top).toBeGreaterThanOrEqual(44);
    expect(stacked.second.left).toBe(stacked.amount.left);
    expect(stacked.second.width).toBe(stacked.first.width);
  })
);
