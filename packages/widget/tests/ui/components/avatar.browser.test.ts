import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  AvatarCases,
  TokenAvatarCases,
} from "../../../src/ui/components/avatar.cases.ts";
import { byRole, mountCase } from "../../support/mount-view.ts";

const settle = (check: () => unknown) =>
  Effect.promise(() => expect.poll(check).toBeTruthy());

describe("Avatar", () => {
  it.effect("shows a loaded logo whole, on no ring", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AvatarCases.image);
      const avatar = byRole(root, "img", "Lido");

      yield* settle(() => avatar.querySelector("img"));
      expect(getComputedStyle(avatar).outlineStyle).toBe("none");
    })
  );

  it.effect("shows the name's initials when the logo fails", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AvatarCases.fallback);
      const avatar = byRole(root, "img", "Lido");

      yield* settle(() => avatar.textContent === "L");
      expect(avatar.querySelector("img")).toBeNull();
    })
  );

  it.effect("draws initials past an address's 0x", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AvatarCases.fallbackInitials);

      yield* settle(
        () =>
          byRole(root, "img", "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984")
            .textContent === "1"
      );
      expect(byRole(root, "img", "Lido Staked Ether").textContent).toBe("LS");
    })
  );

  it.effect("keeps an initial from past the basic plane whole", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(AvatarCases.fallbackInitials);

      yield* settle(() => byRole(root, "img", "𝗦take").textContent !== "");
      expect(byRole(root, "img", "𝗦take").textContent).toBe("𝗦");
      expect(byRole(root, "img", "𝗦take 𝗙ish").textContent).toBe("𝗦𝗙");
    })
  );
});

describe("TokenAvatar", () => {
  it.effect("leaves no badge when the network's logo fails", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TokenAvatarCases.networkFails);
      const avatar = byRole(root, "img", "ETH");

      yield* settle(() => avatar.querySelector("img"));
      yield* settle(
        () =>
          [...(avatar.parentElement?.children ?? [])].filter(
            (child) => !child.hasAttribute("hidden")
          ).length === 1
      );
    })
  );

  it.effect("shows the token's initial when its logo fails", () =>
    Effect.gen(function* () {
      const root = yield* mountCase(TokenAvatarCases.fallback);

      yield* settle(() => byRole(root, "img", "USDC").textContent === "U");
    })
  );
});
