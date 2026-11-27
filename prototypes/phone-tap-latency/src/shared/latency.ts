// Keeps the last N latency samples and computes median and percentiles.
export class LatencyWindow {
  private readonly samples: number[] = [];

  constructor(private readonly capacity = 100) {}

  // Adds a sample, dropping the oldest when full.
  add(ms: number): void {
    this.samples.push(ms);
    if (this.samples.length > this.capacity) this.samples.shift();
  }

  // Number of samples kept.
  get count(): number {
    return this.samples.length;
  }

  // Most recent sample, or null.
  get last(): number | null {
    return this.samples.at(-1) ?? null;
  }

  // Nearest-rank percentile (0-100) of the kept samples, or null.
  percentile(p: number): number | null {
    if (this.samples.length === 0) return null;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const rank = Math.ceil((p / 100) * sorted.length);
    const index = Math.min(sorted.length - 1, Math.max(0, rank - 1));
    return sorted[index] ?? null;
  }

  // 50th percentile.
  get median(): number | null {
    return this.percentile(50);
  }

  // 95th percentile: the slow presses players notice.
  get p95(): number | null {
    return this.percentile(95);
  }
}

export const LATENCY_TARGET_MS = 100;

// Formats milliseconds for display.
export function formatMs(ms: number | null): string {
  return ms === null ? "–" : `${ms.toFixed(1)} ms`;
}
