// Shader time (play, pause, scrub, speed) and the slow-frame watchdog.
export interface FrameTime {
  time: number;
  delta: number;
  frame: number;
}

export class PreviewClock {
  time = 0;
  frame = 0;
  speed = 1;
  playing = true;
  private last: number | null = null;

  tick(nowMs: number): FrameTime {
    // Time only advances between two consecutive playing frames: pauses and hidden periods do not count.
    const delta = this.playing && this.last !== null ? ((nowMs - this.last) / 1000) * this.speed : 0;
    this.last = nowMs;
    this.time += delta;
    const result = { time: this.time, delta, frame: this.frame };
    if (this.playing) this.frame++;
    return result;
  }

  suspend(): void {
    this.last = null;
  }

  pause(): void {
    this.playing = false;
    this.suspend();
  }

  play(): void {
    this.playing = true;
    this.suspend();
  }

  restart(): void {
    this.time = 0;
    this.frame = 0;
    this.suspend();
  }

  seek(time: number): void {
    this.time = Math.max(0, time);
    this.suspend();
  }
}

export const MAX_FRAME_MS = 250;

/**
 * Trips when frames are too slow. A measured (GPU-synchronised) frame trips at once; frame intervals trip only twice in
 * a row, so that one unrelated stall of the application does not stop the preview.
 */
export class FrameWatchdog {
  private slow = 0;

  constructor(readonly maxFrameMs = MAX_FRAME_MS) {}

  measured(ms: number): boolean {
    return ms > this.maxFrameMs;
  }

  interval(ms: number): boolean {
    this.slow = ms > this.maxFrameMs ? this.slow + 1 : 0;
    if (this.slow < 2) return false;
    this.slow = 0;
    return true;
  }

  reset(): void {
    this.slow = 0;
  }
}
