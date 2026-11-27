import { describe, expect, it } from "vitest";
import { LatencyWindow } from "../src/shared/latency.js";

describe("LatencyWindow", () => {
  it("is empty at start", () => {
    const window = new LatencyWindow();
    expect(window.count).toBe(0);
    expect(window.last).toBeNull();
    expect(window.median).toBeNull();
  });

  it("computes nearest-rank percentiles", () => {
    const window = new LatencyWindow();
    for (let ms = 1; ms <= 100; ms++) window.add(ms);
    expect(window.median).toBe(50);
    expect(window.p95).toBe(95);
    expect(window.percentile(100)).toBe(100);
    expect(window.last).toBe(100);
  });

  it("keeps only the most recent samples", () => {
    const window = new LatencyWindow(3);
    for (const ms of [500, 1, 2, 3]) window.add(ms);
    expect(window.count).toBe(3);
    expect(window.percentile(100)).toBe(3);
  });
});
