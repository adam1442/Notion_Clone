// Tool window "Shader Preview": WebGL2 canvas, transport controls, uniform controls and compile errors.
// Unmounted when hidden, so it costs nothing then; while mounted it also stops when the page or canvas is invisible.
import type * as Monaco from 'monaco-editor';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { platform } from '@/app/services';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { EditorService } from '@/features/editor/service/EditorService';
import { getDoc } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { basename, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useWorkspace } from '@/state/workspace.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Select } from '@/ui/Select';
import { hasGlslExtension, inferStage } from '../../engine/stage';
import { PreviewEngine } from '../../preview/engine';
import type { PreviewStatus } from '../../preview/engine';
import { DEFAULT_STATE, loadState, saveState } from '../../preview/persist';
import type { PersistEnv, PreviewState } from '../../preview/persist';
import { fromHex, mergeValues, parseUniforms, toHex } from '../../preview/uniforms';
import type { UniformControl } from '../../preview/uniforms';
import { usePreviewTarget } from './store';
import '../glsl.css';
import { observeResize } from '@/ui/observers';

const RELOAD_DELAY_MS = 300;
const SAVE_DELAY_MS = 600;
const SCALES = ['0.25', '0.5', '0.75', '1', '1.5', '2'];
const SPEEDS = ['0.1', '0.25', '0.5', '1', '2', '4'];
const MARKERS = 'glsl-preview';

const persistEnv = (): PersistEnv => ({ fs: platform().fs, store: platform().store, root: useWorkspace.getState().root ?? null });

function activeShaderPath(groups: ReturnType<typeof useGroups.getState>): string | null {
  const path = groups.groups[groups.focused]?.active;
  return path && hasGlslExtension(path) ? path : null;
}

async function loadImage(path: string): Promise<ImageBitmap> {
  const bytes = await platform().fs.readBytes(path);
  return createImageBitmap(new Blob([bytes as BlobPart], { type: /\.png$/i.test(path) ? 'image/png' : 'image/jpeg' }));
}

function publishMarkers(model: Monaco.editor.ITextModel, status: PreviewStatus): void {
  if (model.isDisposed()) return;
  if (status.state !== 'error') return void markerPipeline.clearOwner(MARKERS, model);
  markerPipeline.publish(
    MARKERS,
    model,
    status.errors.map((e) => {
      const line = Math.min(e.line, model.getLineCount());
      return {
        startLineNumber: line,
        startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
        endLineNumber: line,
        endColumn: model.getLineMaxColumn(line),
        message: e.message,
        source: MARKERS,
        severity: (e.severity === 'error' ? 8 : 4) as Monaco.MarkerSeverity,
      };
    }),
  );
}

interface ControlProps {
  control: UniformControl;
  value: number[];
  onChange(value: number[]): void;
}

function Control({ control, value, onChange }: ControlProps) {
  if (control.kind === 'checkbox') return <Checkbox label={control.name} checked={value[0] !== 0} onChange={(v: boolean) => onChange([v ? 1 : 0])} />;
  if (control.kind === 'color') {
    return (
      <label className="glsl-uniform">
        <span>{control.name}</span>
        <input type="color" value={toHex(value)} onChange={(e) => onChange([...fromHex(e.target.value), ...value.slice(3)])} />
      </label>
    );
  }
  if (control.kind === 'pad') {
    const pick = (e: PointerEvent<HTMLDivElement>): void => {
      if (!e.buttons) return;
      const box = e.currentTarget.getBoundingClientRect();
      const clamp = (n: number): number => Math.min(1, Math.max(0, n));
      const span = control.max - control.min;
      onChange([control.min + clamp((e.clientX - box.left) / box.width) * span, control.min + clamp(1 - (e.clientY - box.top) / box.height) * span]);
    };
    const percent = (n: number): number => ((n - control.min) / (control.max - control.min || 1)) * 100;
    return (
      <div className="glsl-uniform">
        <span>{control.name}</span>
        <div
          className="glsl-pad"
          role="slider"
          tabIndex={0}
          aria-label={`${control.name} (arrow keys)`}
          aria-valuenow={value[0]}
          aria-valuetext={`${value[0].toFixed(3)}, ${value[1].toFixed(3)}`}
          onPointerDown={pick}
          onPointerMove={pick}
          onKeyDown={(e) => {
            const step = (control.max - control.min) / 50;
            const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
            const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
            if (!dx && !dy) return;
            e.preventDefault();
            onChange([value[0] + dx, value[1] + dy]);
          }}
        >
          <i style={{ left: `${percent(value[0])}%`, bottom: `${percent(value[1])}%` }} />
        </div>
      </div>
    );
  }
  return (
    <fieldset className="glsl-uniform-group">
      <legend>
        {control.type} {control.name}
      </legend>
      {value.map((v, i) => (
        <label className="glsl-uniform" key={i}>
          <input
            type="range"
            aria-label={`${control.name}${control.size > 1 ? ` component ${i + 1}` : ''}`}
            min={control.min}
            max={control.max}
            step={control.step}
            value={v}
            onChange={(e) => onChange(value.map((old, k) => (k === i ? Number(e.target.value) : old)))}
          />
          <output>{control.integer ? v : v.toFixed(3)}</output>
        </label>
      ))}
    </fieldset>
  );
}

export default function PreviewPanel() {
  const pinned = usePreviewTarget((s) => s.pinned);
  const active = useGroups(activeShaderPath);
  // Following the editor keeps the last shader when a non-shader file gets the focus.
  const [followed, setFollowed] = useState<string | null>(active);
  if (active && active !== followed) setFollowed(active);
  const path = pinned ?? followed;

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const timeLabel = useRef<HTMLSpanElement>(null);
  const fpsLabel = useRef<HTMLSpanElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const engine = useRef<PreviewEngine | null>(null);

  const [unavailable, setUnavailable] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState<PreviewStatus>({ state: 'empty', errors: [], notes: [] });
  const [controls, setControls] = useState<UniformControl[]>([]);
  const [state, setState] = useState<PreviewState>(DEFAULT_STATE);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [slowMessage, setSlowMessage] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const statusTarget = useRef<Monaco.editor.ITextModel | null>(null);
  const [documentRevision, setDocumentRevision] = useState(0);

  // Engine lifetime = panel lifetime.
  useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext('webgl2', { preserveDrawingBuffer: false, antialias: false, alpha: false });
    if (!gl) {
      setUnavailable(true);
      return;
    }
    const preview = new PreviewEngine(gl, {
      schedule: (callback) => requestAnimationFrame(callback),
      cancel: (handle) => cancelAnimationFrame(handle),
      now: () => performance.now(),
      status: (next) => {
        setStatus(next);
        if (statusTarget.current) publishMarkers(statusTarget.current, next);
      },
      frame: (time, fps) => {
        // Written straight to the DOM: no React render per frame.
        if (timeLabel.current) timeLabel.current.textContent = `${time.toFixed(2)} s`;
        if (fpsLabel.current) fpsLabel.current.textContent = `${fps} fps`;
        if (scrub.current && document.activeElement !== scrub.current) scrub.current.value = String(time % 60);
      },
      slow: (message) => {
        setPlaying(false);
        setSlowMessage(message);
      },
    });
    engine.current = preview;

    let intersecting = true;
    const visibility = (): void => preview.setVisible(intersecting && document.visibilityState === 'visible');
    const observer = new IntersectionObserver((entries) => {
      intersecting = entries[entries.length - 1].isIntersecting;
      visibility();
    });
    observer.observe(element);
    document.addEventListener('visibilitychange', visibility);
    const lost = (e: Event): void => {
      e.preventDefault(); // allows the browser to restore the context
      preview.contextLost();
    };
    const restored = (): void => preview.contextRestored();
    element.addEventListener('webglcontextlost', lost);
    element.addEventListener('webglcontextrestored', restored);
    visibility();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
      element.removeEventListener('webglcontextlost', lost);
      element.removeEventListener('webglcontextrestored', restored);
      if (statusTarget.current && !statusTarget.current.isDisposed()) markerPipeline.clearOwner(MARKERS, statusTarget.current);
      preview.dispose();
      engine.current = null;
    };
  }, []);

  // Canvas resolution follows the panel size and the scale setting.
  useEffect(() => {
    const element = canvas.current!;
    const resize = (): void => {
      const width = Math.max(1, Math.round(element.clientWidth * state.scale));
      const height = Math.max(1, Math.round(element.clientHeight * state.scale));
      element.width = width;
      element.height = height;
      engine.current?.resize(width, height);
    };
    const observer = observeResize(element, resize);
    resize();
    return () => observer.disconnect();
  }, [state.scale]);

  // Restore the saved state of the shader.
  useEffect(() => {
    let cancelled = false;
    setLoadedFor(null);
    setSlowMessage(null);
    if (!path) return;
    void loadState(persistEnv(), path).then((saved) => {
      if (cancelled) return;
      setState(saved);
      setLoadedFor(path);
      engine.current?.clock.restart();
      if (engine.current) engine.current.clock.speed = saved.speed;
    });
    return () => void (cancelled = true);
  }, [path]);

  // A document may not be open yet (pinned file, session restore).
  useEffect(() => {
    if (!path || getDoc(path)) return;
    const subscription = EditorService.onDidOpen(() => setDocumentRevision((n) => n + 1));
    return () => subscription();
  }, [path]);

  // Hot reload: compile now, then 300 ms after each edit.
  useEffect(() => {
    if (!path || loadedFor !== path) return;
    const model = getDoc(path)?.model;
    if (!model) return;
    statusTarget.current = model;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reload = (): void => {
      const text = model.getValue();
      const found = parseUniforms(text);
      setControls(found);
      const preview = engine.current;
      if (!preview) return;
      preview.auto = Object.fromEntries(found.filter((c) => c.source).map((c) => [c.name, c.source!]));
      preview.load(text, inferStage(path, text).stage);
    };
    reload();
    const subscription = model.onDidChangeContent(() => {
      clearTimeout(timer);
      timer = setTimeout(reload, RELOAD_DELAY_MS);
    });
    return () => {
      clearTimeout(timer);
      subscription.dispose();
      if (!model.isDisposed()) markerPipeline.clearOwner(MARKERS, model);
    };
  }, [path, loadedFor, documentRevision]);

  const values = useMemo(() => mergeValues(controls, state.values), [controls, state.values]);
  useEffect(() => {
    if (!engine.current) return;
    engine.current.values = values;
    engine.current.redraw();
  }, [values]);

  // Textures chosen for the samplers.
  const samplers = controls.filter((c) => c.kind === 'texture').map((c) => c.name);
  const channels = [...new Set([...samplers, ...(status.state === 'ok' ? (engine.current?.samplers ?? []) : [])])];
  const textureKey = JSON.stringify(channels.map((name) => [name, state.textures[name] ?? 'noise']));
  useEffect(() => {
    const folder = useWorkspace.getState().root;
    for (const [name, choice] of JSON.parse(textureKey) as [string, string][]) {
      if (choice === 'black' || choice === 'white' || choice === 'noise') engine.current?.setTexture(name, choice);
      else {
        const file = /^([A-Za-z]:|\/)/.test(choice) || !folder ? choice : join(folder, choice);
        loadImage(file).then(
          (image) => engine.current?.setTexture(name, image),
          () => notify({ kind: 'warning', title: 'Shader preview', message: `Cannot load the image ${choice}.` }),
        );
      }
    }
  }, [textureKey]);

  useEffect(() => {
    if (!path || loadedFor !== path) return;
    const timer = setTimeout(() => void saveState(persistEnv(), path, state).catch(() => undefined), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state, path, loadedFor]);

  const toggle = (): void => {
    const preview = engine.current;
    if (!preview) return;
    if (playing) preview.pause();
    else preview.play();
    setSlowMessage(null);
    setPlaying(!playing);
  };

  const screenshot = async (): Promise<void> => {
    const element = canvas.current;
    if (!element || !engine.current?.renderNow()) return;
    // Read back in the same task as the draw: the drawing buffer is not preserved.
    const blob = await new Promise<Blob | null>((resolve) => element.toBlob(resolve, 'image/png'));
    const target = blob && (await platform().dialog.saveAs({ defaultPath: `${path ? basename(path) : 'shader'}.png` }));
    if (!blob || !target) return;
    await platform().fs.writeBytes(target.replace(/\\/g, '/'), new Uint8Array(await blob.arrayBuffer()));
    notify({ kind: 'success', title: 'Screenshot saved', message: target, timeoutMs: 3000 });
  };

  const mouse = (e: PointerEvent<HTMLCanvasElement>): void => {
    const preview = engine.current;
    if (!preview) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * e.currentTarget.width;
    const y = (1 - (e.clientY - box.top) / box.height) * e.currentTarget.height;
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture(e.pointerId);
      Object.assign(preview.mouse, { x, y, clickX: x, clickY: y });
    } else if (e.type === 'pointerup') {
      preview.mouse.clickX = -Math.abs(preview.mouse.clickX);
      preview.mouse.clickY = -Math.abs(preview.mouse.clickY);
    } else if (e.buttons & 1) {
      Object.assign(preview.mouse, { x, y });
    } else return;
    preview.redraw();
  };

  const chooseImage = async (name: string): Promise<void> => {
    const picked = await platform().dialog.pickFile({ title: `Image for ${name}`, filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] });
    const folder = useWorkspace.getState().root;
    if (!picked) return;
    const file = picked.replace(/\\/g, '/');
    if (!folder || !file.startsWith(`${folder}/`)) return void notify({ kind: 'info', title: 'Shader preview', message: 'Choose an image inside the open folder.' });
    const relative = file.slice(folder.length + 1);
    setImages((list) => [...new Set([...list, relative])]);
    setState((s) => ({ ...s, textures: { ...s.textures, [name]: relative } }));
  };

  return (
    <div className="glsl-preview" ref={root}>
      <div className="glsl-row" role="toolbar" aria-label="Preview controls">
        <Button size="sm" onClick={toggle} disabled={unavailable}>
          {playing ? 'Pause' : 'Play'}
        </Button>
        <Button size="sm" onClick={() => engine.current?.restart()} disabled={unavailable}>
          Restart
        </Button>
        <input
          ref={scrub}
          type="range"
          aria-label="Shader time (0 to 60 seconds)"
          min={0}
          max={60}
          step={0.01}
          defaultValue={0}
          onChange={(e) => engine.current?.seek(Number(e.target.value))}
        />
        <span ref={timeLabel} className="glsl-mono">
          0.00 s
        </span>
        <span ref={fpsLabel} className="glsl-mono">
          0 fps
        </span>
        <Select
          aria-label="Speed"
          options={SPEEDS.map((v) => ({ value: v, label: `${v}× speed` }))}
          value={String(state.speed)}
          onChange={(v) => {
            if (engine.current) engine.current.clock.speed = Number(v);
            setState((s) => ({ ...s, speed: Number(v) }));
          }}
        />
        <Select aria-label="Resolution scale" options={SCALES.map((v) => ({ value: v, label: v === '1' ? 'Fit (1×)' : `${v}×` }))} value={String(state.scale)} onChange={(v) => setState((s) => ({ ...s, scale: Number(v) }))} />
        <Button size="sm" onClick={() => void screenshot()} disabled={unavailable}>
          Screenshot
        </Button>
        <Button size="sm" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())} disabled={unavailable}>
          Fullscreen
        </Button>
        <Checkbox label="Pin to this shader" checked={pinned !== null} disabled={!path} onChange={(v: boolean) => usePreviewTarget.setState({ pinned: v ? path : null })} />
      </div>
      <div className="glsl-row glsl-note">{path ? basename(path) : 'Open a fragment shader or a ShaderToy shader.'}</div>
      <div className="glsl-stage" ref={stage}>
        <canvas ref={canvas} aria-label="Shader output" onPointerDown={mouse} onPointerMove={mouse} onPointerUp={mouse} />
        {(unavailable || slowMessage || status.errors.length > 0) && (
          <div className="glsl-overlay" role="alert">
            {unavailable && <p>WebGL2 is not available, so shaders cannot be previewed on this system.</p>}
            {slowMessage && <p>{slowMessage}</p>}
            {status.errors.map((e, i) => (
              <button key={i} type="button" className="glsl-linkbutton" onClick={() => path && void EditorService.openFile(path, { line: e.line, column: 1 })}>
                {status.state === 'error' ? `Line ${e.line}: ` : ''}
                {e.message}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="glsl-uniforms">
        {status.notes.map((note) => (
          <p className="glsl-note" key={note}>
            {note}
          </p>
        ))}
        {controls
          .filter((c) => c.size > 0 && c.kind !== 'auto')
          .map((c) => (
            <Control key={c.name} control={c} value={values[c.name]} onChange={(v) => setState((s) => ({ ...s, values: { ...s.values, [c.name]: v } }))} />
          ))}
        {channels.map((name) => {
          const current = state.textures[name] ?? 'noise';
          const options = ['noise', 'black', 'white', ...new Set([...images, ...(/^(noise|black|white)$/.test(current) ? [] : [current])])];
          return (
            <div className="glsl-uniform" key={name}>
              <span>{name}</span>
              <Select aria-label={`Texture of ${name}`} options={options.map((v) => ({ value: v, label: v }))} value={current} onChange={(v) => setState((s) => ({ ...s, textures: { ...s.textures, [name]: v } }))} />
              <Button size="sm" onClick={() => void chooseImage(name)}>
                Image…
              </Button>
            </div>
          );
        })}
        {controls.length > 0 && (
          <Button size="sm" onClick={() => setState((s) => ({ ...s, values: {} }))}>
            Reset uniforms
          </Button>
        )}
      </div>
    </div>
  );
}
