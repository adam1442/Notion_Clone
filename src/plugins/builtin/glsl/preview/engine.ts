// Drives the renderer: builds the program from editor text, runs frames only while visible and playing, keeps the
// last good frame, and pauses on slow frames. No React, no app services.
import { FrameWatchdog, PreviewClock } from './clock';
import { PreviewRenderer } from './renderer';
import { buildPreview, mapLog } from './source';
import type { LogEntry, PreviewProgram } from './source';
import type { ShaderStage } from '../engine/targets';

export interface Mouse {
  x: number;
  y: number;
  /** Position of the last press; negative while the button is up (ShaderToy semantics). */
  clickX: number;
  clickY: number;
}

export interface PreviewStatus {
  state: 'ok' | 'error' | 'unsupported' | 'empty';
  errors: LogEntry[];
  notes: string[];
}

export interface EngineHost {
  schedule(callback: (now: number) => void): number;
  cancel(handle: number): void;
  now(): number;
  status(status: PreviewStatus): void;
  frame(time: number, fps: number): void;
  slow(message: string): void;
}

export class PreviewEngine {
  readonly clock = new PreviewClock();
  readonly mouse: Mouse = { x: 0, y: 0, clickX: 0, clickY: 0 };
  values: Record<string, number[]> = {};
  /** Uniform name → what the preview feeds it. */
  auto: Record<string, 'time' | 'resolution' | 'mouse'> = {};
  private readonly renderer: PreviewRenderer;
  private readonly watchdog = new FrameWatchdog();
  private program: PreviewProgram | null = null;
  private handle: number | null = null;
  private visible = false;
  private width = 1;
  private height = 1;
  private lastFrame: number | null = null;
  private frames: number[] = [];
  private measureNext = false;

  constructor(
    gl: WebGL2RenderingContext,
    private readonly host: EngineHost,
  ) {
    this.renderer = new PreviewRenderer(gl);
  }

  get samplers(): readonly string[] {
    return this.renderer.samplerNames;
  }

  load(text: string, stage: ShaderStage): void {
    const built = buildPreview(text, stage);
    if (!built.ok) {
      this.host.status({ state: 'unsupported', errors: built.reasons.map((message) => ({ severity: 'error', line: 1, message })), notes: [] });
      return;
    }
    const result = this.renderer.setProgram(built.vertex, built.fragment);
    this.host.status({ state: result.ok ? 'ok' : 'error', errors: result.ok ? [] : mapLog(result.log, built), notes: built.notes });
    if (!result.ok) return; // the previous program keeps running
    this.program = built;
    this.measureNext = true;
    this.watchdog.reset();
    this.redraw();
  }

  setTexture(name: string, source: Parameters<PreviewRenderer['setTexture']>[1]): void {
    this.renderer.setTexture(name, source);
    this.redraw();
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.redraw();
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    this.clock.suspend();
    this.lastFrame = null;
    if (visible) this.redraw();
    else this.stop();
  }

  play(): void {
    this.clock.play();
    this.watchdog.reset();
    this.lastFrame = null;
    this.redraw();
  }

  pause(): void {
    this.clock.pause();
    this.stop();
    this.redraw();
  }

  restart(): void {
    this.clock.restart();
    this.redraw();
  }

  seek(time: number): void {
    this.clock.seek(time);
    this.redraw();
  }

  /** Requests one frame (the loop continues by itself while playing). */
  redraw(): void {
    if (this.visible && this.program && this.handle === null) this.handle = this.host.schedule(this.tick);
  }

  /** Draws synchronously, so the canvas can be read back right after (screenshot). */
  renderNow(): boolean {
    return this.draw(this.clock.time, 0, this.clock.frame);
  }

  contextLost(): void {
    this.stop();
    this.renderer.contextLost();
    this.host.status({ state: 'error', errors: [{ severity: 'error', line: 1, message: 'The graphics context was lost. Waiting for the GPU…' }], notes: [] });
  }

  contextRestored(): void {
    this.renderer.contextRestored();
    this.host.status({ state: 'ok', errors: [], notes: [] });
    this.redraw();
  }

  dispose(): void {
    this.stop();
    this.renderer.dispose();
    this.program = null;
  }

  private stop(): void {
    if (this.handle !== null) this.host.cancel(this.handle);
    this.handle = null;
    this.lastFrame = null;
  }

  private uniformValues(time: number, delta: number, frame: number): Record<string, readonly number[]> {
    const { mouse, width, height } = this;
    const date = new Date();
    const seconds = date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000;
    const values: Record<string, readonly number[]> = {
      ...this.values,
      iResolution: [width, height, 1],
      iTime: [time],
      iTimeDelta: [delta],
      iFrame: [frame],
      iMouse: [mouse.x, mouse.y, mouse.clickX, mouse.clickY],
      iDate: [date.getFullYear(), date.getMonth(), date.getDate(), seconds],
    };
    for (const [name, source] of Object.entries(this.auto)) {
      values[name] = source === 'time' ? [time] : source === 'resolution' ? [width, height, 1] : [mouse.x, mouse.y, mouse.clickX, mouse.clickY];
    }
    return values;
  }

  private draw(time: number, delta: number, frame: number): boolean {
    return this.renderer.draw(this.width, this.height, this.uniformValues(time, delta, frame));
  }

  private readonly tick = (now: number): void => {
    this.handle = null;
    if (!this.visible) return;
    const { time, delta, frame } = this.clock.tick(now);
    const interval = this.lastFrame === null ? 0 : now - this.lastFrame;
    this.lastFrame = this.clock.playing ? now : null;
    let slow = this.clock.playing && interval > 0 && this.watchdog.interval(interval);
    const started = this.host.now();
    if (!this.draw(time, delta, frame)) return;
    if (this.measureNext) {
      // The first frame of a new program is timed with a GPU round trip.
      this.measureNext = false;
      this.renderer.sync();
      slow ||= this.watchdog.measured(this.host.now() - started);
    }
    this.frames = [...this.frames.filter((t) => now - t < 1000), now];
    this.host.frame(time, this.clock.playing ? this.frames.length : 0);
    if (slow && this.clock.playing) {
      this.clock.pause();
      this.lastFrame = null;
      this.host.slow(`A frame took more than ${this.watchdog.maxFrameMs} ms, so the preview was paused. Lower the resolution scale or simplify the shader.`);
      return;
    }
    if (this.clock.playing) this.redraw();
  };
}
