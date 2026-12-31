import { describe, expect, it } from "vitest";

import {
  cubicBezier,
  motionEasing,
  motionEasingPoints,
} from "../../../src/ui/tokens/motion-timing.ts";

/**
 * The point on the curve at parameter `t`, by de Casteljau's construction:
 * an independent reading of the same cubic.
 */
const pointAt = (t: number) => {
  const [x1, y1, x2, y2] = motionEasingPoints;
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const point = (p0: number, p1: number, p2: number, p3: number) => {
    const a = lerp(p0, p1);
    const b = lerp(p1, p2);
    const c = lerp(p2, p3);
    return lerp(lerp(a, b), lerp(b, c));
  };
  return { x: point(0, x1, x2, 1), y: point(0, y1, y2, 1) };
};

describe("cubicBezier", () => {
  it("starts at 0 and ends at 1", () => {
    expect(motionEasing(0)).toBe(0);
    expect(motionEasing(1)).toBe(1);
    expect(motionEasing(-0.5)).toBe(0);
    expect(motionEasing(1.5)).toBe(1);
  });

  it("follows the curve its control points draw", () => {
    for (const t of [0.05, 0.2, 0.35, 0.5, 0.75, 0.95]) {
      const { x, y } = pointAt(t);
      expect(motionEasing(x)).toBeCloseTo(y, 5);
    }
  });

  it("eases out: fast at first, then settling", () => {
    expect(motionEasing(0.25)).toBeGreaterThan(0.5);
    expect(motionEasing(0.9)).toBeGreaterThan(0.99);
  });

  it("is linear for linear control points", () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    expect(linear(0.3)).toBeCloseTo(0.3, 6);
  });

  it("solves a curve whose slope flattens", () => {
    const steep = cubicBezier(0, 1, 1, 0);
    expect(steep(0.5)).toBeCloseTo(0.5, 5);
  });
});
