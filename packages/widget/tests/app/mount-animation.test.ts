import { assert, describe, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { Story } from "effect/ui/testing";
import { afterEach, vi } from "vitest";

import {
  MountAnimation,
  mountRevealGate,
} from "../../src/app/mount-animation.ts";
import { completedMountAnimationStep } from "../../src/features/mount-animation/index.ts";
import {
  completeMountAnimationStep,
  initialMountAnimation,
  isMountAnimationFinished,
} from "../../src/features/mount-animation/model/mount-animation.ts";
import {
  isMountRevealSettled,
  makeMountRevealGate,
  observeMountRevealFrame,
} from "../../src/features/mount-animation/model/reveal-gate.ts";

const animated = {
  disableInitLayoutAnimation: false,
  mountAnimationStartsFinished: false,
};

describe("mount animation state", () => {
  it("tracks the Earn page and the layout steps", () => {
    const start = initialMountAnimation(animated);
    assert.deepStrictEqual(start, { earnPage: false, layout: false });

    const opened = completeMountAnimationStep(start, "layout");
    assert.deepStrictEqual(opened, { earnPage: false, layout: true });
    assert.isFalse(isMountAnimationFinished(opened));

    assert.isTrue(
      isMountAnimationFinished(completeMountAnimationStep(start, "all"))
    );
  });

  it("starts finished for variants whose animation starts finished", () => {
    assert.deepStrictEqual(
      initialMountAnimation({
        ...animated,
        mountAnimationStartsFinished: true,
      }),
      { earnPage: true, layout: true }
    );
  });

  it("starts with the layout step done when the host disables the reveal", () => {
    assert.deepStrictEqual(
      initialMountAnimation({ ...animated, disableInitLayoutAnimation: true }),
      { earnPage: false, layout: true }
    );
  });
});

describe("MountAnimation", () => {
  it.effect("tells its parent once, however often a step arrives", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MountAnimation, animated);
      assert.deepStrictEqual(s.subscriptions, ["mount-reveal-gate"]);

      s.send({ _tag: "RevealReady" });
      assert.isTrue(s.model.revealReady);
      assert.deepStrictEqual(s.subscriptions, []);

      s.send(completedMountAnimationStep("layout"));
      s.send(completedMountAnimationStep("earnPage"));
      s.emitted({ _tag: "Completed" });

      s.send(completedMountAnimationStep("all"));
      s.send(completedMountAnimationStep("layout"));
    })
  );

  it.effect("tells its parent at mount when it starts finished", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MountAnimation, {
        ...animated,
        mountAnimationStartsFinished: true,
      });

      s.emitted({ _tag: "Completed" });
      assert.deepStrictEqual(s.subscriptions, []);
    })
  );

  it.effect("needs no reveal gate when the host disables the reveal", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(MountAnimation, {
        ...animated,
        disableInitLayoutAnimation: true,
      });

      assert.isTrue(s.model.revealReady);
      s.send(completedMountAnimationStep("earnPage"));
      s.emitted({ _tag: "Completed" });
    })
  );
});

const observeFrames = (gaps: ReadonlyArray<number>) =>
  gaps.reduce(
    (current, gap) => {
      const at = current.at + gap;
      return { at, gate: observeMountRevealFrame(current.gate, at) };
    },
    { at: 0, gate: makeMountRevealGate() }
  ).gate;

describe("mount reveal gate model", () => {
  it("needs a baseline frame before any frame can count as quiet", () => {
    assert.isFalse(isMountRevealSettled(observeFrames([0, 8, 8])));
    assert.isTrue(isMountRevealSettled(observeFrames([0, 8, 8, 8])));
  });

  it("settles on consecutive frames served at display pace", () => {
    assert.isTrue(isMountRevealSettled(observeFrames([0, 16, 16, 16])));
  });

  it("restarts the count when a frame absorbs work", () => {
    assert.isFalse(isMountRevealSettled(observeFrames([0, 8, 8, 47, 8, 8])));
    assert.isTrue(isMountRevealSettled(observeFrames([0, 8, 8, 47, 8, 8, 8])));
  });

  it("never settles while every frame stays slow", () => {
    assert.isFalse(
      isMountRevealSettled(observeFrames([0, 40, 40, 40, 40, 40, 40]))
    );
  });
});

/** A `requestAnimationFrame` the test serves frames from by hand. */
const installFrameDriver = () => {
  const clock = { now: 0, scheduled: null as FrameRequestCallback | null };
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    clock.scheduled = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    clock.scheduled = null;
  });
  return {
    advance: (byMillis: number) => {
      clock.now += byMillis;
      const callback = clock.scheduled;
      clock.scheduled = null;
      callback?.(clock.now);
    },
    pending: () => clock.scheduled !== null,
  };
};

describe("mount reveal gate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.effect("holds the reveal for the floor, then opens on quiet frames", () =>
    Effect.gen(function* () {
      const frames = installFrameDriver();
      const gate = yield* Effect.forkChild(mountRevealGate);

      yield* TestClock.adjust("299 millis");
      assert.isFalse(frames.pending());
      yield* TestClock.adjust("1 millis");
      assert.isTrue(frames.pending());
      assert.isUndefined(gate.pollUnsafe());

      for (let frame = 0; frame < 4; frame += 1) frames.advance(8);
      yield* Fiber.join(gate);
    })
  );

  it.effect("opens at the bounded fallback when frames never arrive", () =>
    Effect.gen(function* () {
      installFrameDriver();
      const gate = yield* Effect.forkChild(mountRevealGate);

      yield* TestClock.adjust("599 millis");
      assert.isUndefined(gate.pollUnsafe());
      yield* TestClock.adjust("1 millis");
      yield* Fiber.join(gate);
    })
  );

  it.effect("opens at the bounded fallback without requestAnimationFrame", () =>
    Effect.gen(function* () {
      vi.stubGlobal("requestAnimationFrame", undefined);
      const gate = yield* Effect.forkChild(mountRevealGate);

      yield* TestClock.adjust("600 millis");
      yield* Fiber.join(gate);
    })
  );
});
