import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '@/platform/types';
import { FrameWatchdog, PreviewClock } from '../../preview/clock';
import { PreviewEngine } from '../../preview/engine';
import type { PreviewStatus } from '../../preview/engine';
import { loadState, sanitize, saveState } from '../../preview/persist';
import { noisePixels, PreviewRenderer } from '../../preview/renderer';
import { buildPreview, isShaderToy, mapLog, vertexShader } from '../../preview/source';
import type { PreviewProgram } from '../../preview/source';
import { fromHex, mergeValues, parseUniforms, toHex } from '../../preview/uniforms';
import { FakeGl } from './fakeGl';
import { memory, readText } from './fakes';

const TOY = `// plasma
uniform float speed; // @range(0, 4, 0.1) @default(1)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  fragColor = vec4(fragCoord / iResolution.xy, sin(iTime * speed), 1);
}
`;

const built = (text: string): PreviewProgram => {
  const r = buildPreview(text, 'fragment');
  if (!r.ok) throw new Error(r.reasons.join());
  return r;
};

describe('buildPreview', () => {
  it('wraps a ShaderToy shader and keeps the line numbers', () => {
    const r = built(TOY);
    expect(r.mode).toBe('shadertoy');
    const lines = r.fragment.split('\n');
    expect(lines[0]).toBe('#version 300 es');
    expect(lines[r.preludeLines]).toBe('// plasma');
    expect(lines[r.preludeLines + 3]).toContain('fragColor = vec4');
    expect(r.userLines).toBe(5);
    expect(r.fragment).toContain('uniform vec4 iMouse;');
    expect(r.fragment).toContain('mainImage(color, gl_FragCoord.xy);');
  });

  it('does not declare a ShaderToy uniform twice and ignores commented-out entry points', () => {
    expect(built('uniform float iTime;\nvoid mainImage(out vec4 c, in vec2 p){ c = vec4(iTime); }').fragment.match(/float iTime;/g)).toHaveLength(1);
    expect(isShaderToy('// void mainImage(\nvoid main(){}')).toBe(false);
    expect(isShaderToy('void mainImage(out vec4 c, vec2 p){}\nvoid main(){}')).toBe(false);
  });

  it('converts desktop GLSL: version, locations, bindings, gl_FragColor, initialisers', () => {
    const r = built('#version 330 core\n#extension GL_ARB_x : enable\nlayout(location = 0) in vec2 uv;\nlayout(binding = 2) uniform sampler2D tex;\nuniform float k = 2.0;\nvoid main(){ gl_FragColor = texture2D(tex, uv) * k; }\n');
    expect(r.mode).toBe('converted');
    const user = r.fragment.split('\n').slice(r.preludeLines);
    expect(user.slice(0, 5)).toEqual(['', '', 'in vec2 uv;', 'uniform sampler2D tex;', 'uniform float k;']);
    expect(r.fragment).toContain('#define gl_FragColor kk_FragColor');
    expect(r.vertex).toContain('out vec2 uv;');
    expect(r.vertex).toContain('uv = p;');
    expect(r.notes.join(' ')).toContain('330');
  });

  it('keeps ES 3.00 and feeds every input', () => {
    const r = built('#version 300 es\nprecision mediump float;\nin vec2 vUv;\nin vec3 pos;\nout vec4 o;\nvoid main(){ o = vec4(vUv, pos.xy); }\n');
    expect(r.mode).toBe('es');
    expect(vertexShader('in vec4 a;\nin float b;\n')).toContain('a = vec4(p, 0.0, 1.0);');
    expect(r.vertex).toContain('pos = vec3(p, 0.0);');
  });

  it.each([
    ['vertex', 'void main(){}', /Vertex shaders/],
    ['compute', 'void main(){}', /no compute stage/],
    ['geometry', 'void main(){}', /geometry stage/],
    ['tess_control', 'void main(){}', /tessellation/],
    ['raygen', 'void main(){}', /Ray tracing/],
    ['fragment', 'float f(){return 1.;}', /No entry point/],
    ['fragment', 'layout(set=0,binding=0) uniform sampler2D t; void main(){}', /Vulkan/],
    ['fragment', 'uniform U { float a; }; void main(){}', /Uniform blocks/],
    ['fragment', 'uniform samplerCube t; void main(){}', /Cube-map/],
    ['fragment', 'buffer B { float a[]; }; void main(){}', /SSBO/],
    ['fragment', '#include "x"\nvoid main(){}', /#include/],
    ['fragment', 'void main(){ double d; }', /Double/],
  ] as const)('explains why a %s shader is not previewable (%#)', (stage, text, reason) => {
    const r = buildPreview(text, stage);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reasons.join(' ')).toMatch(reason);
  });

  it('maps driver logs back to editor lines', () => {
    const program = { preludeLines: 16, userLines: 5 };
    expect(mapLog("ERROR: 0:19: 'x' : undeclared identifier\nWARNING: 0:17: '' : w\nERROR: 0:40: 'mainImage' : no matching\n\0", program)).toEqual([
      { severity: 'error', line: 3, message: "'x' : undeclared identifier" },
      { severity: 'warning', line: 1, message: 'w' },
      { severity: 'error', line: 5, message: expect.stringContaining('wrapper') },
    ]);
    expect(mapLog('link failed', program)).toEqual([{ severity: 'error', line: 1, message: 'link failed' }]);
  });
});

describe('uniform annotations', () => {
  const controls = parseUniforms(`
uniform float speed;          // @range(0, 4, 0.5) @default(1)
// @color @default(1, 0.5, 0)
uniform vec3 tint;
uniform vec2 centre; // @pad
uniform bool on; // @default(true)
uniform int steps;
uniform vec4 a, b;
uniform float scale = 3.0;
uniform float u_time;
uniform vec2 u_resolution;
uniform sampler2D tex;
uniform float iTime;
uniform float list[4];
// uniform float commented;
uniform mat3 m;
/* رنگ */ uniform float persian; // سرعت @range(-1,1)
`);
  const by = Object.fromEntries(controls.map((c) => [c.name, c]));

  it('chooses the control and its range', () => {
    expect(by.speed).toMatchObject({ kind: 'slider', min: 0, max: 4, step: 0.5, value: [1] });
    expect(by.tint).toMatchObject({ kind: 'color', value: [1, 0.5, 0] });
    expect(by.centre.kind).toBe('pad');
    expect(by.on).toMatchObject({ kind: 'checkbox', value: [1] });
    expect(by.steps).toMatchObject({ integer: true, max: 10, step: 1, value: [0] });
    expect(by.a.size).toBe(4);
    expect(by.b.kind).toBe('slider');
    expect(by.scale).toMatchObject({ value: [3], max: 3 });
    expect(by.u_time).toMatchObject({ kind: 'auto', source: 'time' });
    expect(by.u_resolution.source).toBe('resolution');
    expect(by.tex.kind).toBe('texture');
    expect(by.m.value).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(by.persian).toMatchObject({ min: -1, max: 1 });
    expect(by.iTime).toBeUndefined();
    expect(by.list).toBeUndefined();
    expect(by.commented).toBeUndefined();
  });

  it('keeps user values across reloads while the size matches', () => {
    expect(mergeValues(controls, { speed: [2], tint: [1], gone: [1] })).toMatchObject({ speed: [2], tint: [1, 0.5, 0] });
    expect(toHex([1, 0.5, 0])).toBe('#ff8000');
    expect(fromHex('#ff0000')).toEqual([1, 0, 0]);
  });
});

describe('clock and watchdog', () => {
  it('advances only while playing, with speed, scrub and restart', () => {
    const clock = new PreviewClock();
    clock.tick(0);
    expect(clock.tick(500)).toMatchObject({ time: 0.5, delta: 0.5, frame: 1 });
    clock.pause();
    expect(clock.tick(10_000).time).toBe(0.5);
    clock.play();
    expect(clock.tick(20_000).delta).toBe(0);
    clock.speed = 2;
    expect(clock.tick(20_100).time).toBeCloseTo(0.7);
    clock.seek(5);
    expect(clock.tick(30_000).time).toBe(5);
    clock.restart();
    expect(clock.tick(40_000)).toMatchObject({ time: 0, frame: 0 });
  });

  it('trips at once on a measured slow frame but needs two slow intervals', () => {
    const dog = new FrameWatchdog(250);
    expect(dog.measured(251)).toBe(true);
    expect(dog.interval(900)).toBe(false);
    expect(dog.interval(16)).toBe(false);
    expect(dog.interval(300)).toBe(false);
    expect(dog.interval(300)).toBe(true);
  });
});

describe('PreviewRenderer on a fake context', () => {
  const uniforms = (gl: WebGL2RenderingContext) => [
    { name: 'iTime', type: gl.FLOAT },
    { name: 'tint', type: gl.FLOAT_VEC3 },
    { name: 'iChannel0', type: gl.SAMPLER_2D },
    { name: 'iChannelResolution[0]', type: gl.FLOAT_VEC3, size: 4 },
  ];
  const make = () => {
    const { fake, gl } = FakeGl.create();
    fake.uniforms = uniforms(gl);
    return { fake, renderer: new PreviewRenderer(gl) };
  };

  it('keeps the last good program when a build fails and leaks no objects', () => {
    const { fake, renderer } = make();
    expect(renderer.setProgram('v', 'good').ok).toBe(true);
    expect(renderer.setProgram('v', '#FAIL')).toMatchObject({ ok: false, log: expect.stringContaining('undeclared') });
    fake.linkFails = true;
    expect(renderer.setProgram('v', 'good').log).toBe('link failed');
    fake.linkFails = false;
    expect(renderer.ready).toBe(true);
    renderer.setProgram('v', 'good2');
    expect([fake.count('program'), fake.count('shader')]).toEqual([1, 0]);
  });

  it('sets uniforms and textures, replaces textures without leaking, and disposes everything', () => {
    const { fake, renderer } = make();
    renderer.setProgram('v', 'f');
    renderer.draw(64, 32, { iTime: [2], tint: [1, 2, 3] });
    expect(fake.named('uniform1f')[0][1]).toBe(2);
    expect(fake.named('uniform3f')[0].slice(1)).toEqual([1, 2, 3]);
    expect(fake.named('viewport')[0]).toEqual([0, 0, 64, 32]);
    expect(fake.named('drawArrays')).toHaveLength(1);
    renderer.setTexture('iChannel0', 'noise');
    renderer.draw(64, 32, {});
    expect(fake.count('texture')).toBe(1);
    expect(fake.named('uniform3fv')[1][1]).toEqual([256, 256, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]);
    renderer.dispose();
    expect(fake.live.size).toBe(0);
    expect(renderer.draw(1, 1, {})).toBe(false);
    expect(noisePixels(4)).toEqual(noisePixels(4));
  });

  it('rebuilds after a lost context', () => {
    const { fake, renderer } = make();
    renderer.setProgram('v', 'f');
    renderer.draw(1, 1, {});
    renderer.contextLost();
    expect(renderer.ready).toBe(false);
    expect(renderer.setProgram('v', 'f').ok).toBe(false);
    renderer.contextRestored();
    expect(renderer.ready).toBe(true);
    expect(renderer.draw(1, 1, {})).toBe(true);
    expect(fake.named('create:program')).toHaveLength(2);
  });
});

describe('PreviewEngine', () => {
  function make() {
    const { fake, gl } = FakeGl.create();
    fake.uniforms = [{ name: 'iTime', type: gl.FLOAT }, { name: 'u_time', type: gl.FLOAT }];
    let queued: ((now: number) => void) | null = null;
    let clock = 0;
    const statuses: PreviewStatus[] = [];
    const slow: string[] = [];
    const engine = new PreviewEngine(gl, {
      schedule: (cb) => ((queued = cb), 1),
      cancel: () => (queued = null),
      now: () => clock,
      status: (s) => statuses.push(s),
      frame: () => undefined,
      slow: (m) => slow.push(m),
    });
    const frame = (now: number): boolean => {
      const callback = queued;
      queued = null;
      callback?.(now);
      return callback !== null;
    };
    return { fake, engine, frame, statuses, slow, pending: () => queued !== null, setNow: (n: number) => (clock = n) };
  }

  it('runs no frame loop while hidden or paused', () => {
    const t = make();
    t.engine.load(TOY, 'fragment');
    expect(t.pending()).toBe(false);
    t.engine.setVisible(true);
    expect(t.frame(0)).toBe(true);
    expect(t.pending()).toBe(true);
    t.engine.setVisible(false);
    expect(t.pending()).toBe(false);
    t.engine.setVisible(true);
    t.engine.pause();
    expect(t.frame(100)).toBe(true); // one still frame
    expect(t.pending()).toBe(false);
  });

  it('reports errors on editor lines and keeps drawing the last good frame', () => {
    const t = make();
    t.engine.setVisible(true);
    t.engine.load(TOY, 'fragment');
    t.engine.load(`${TOY}// #FAIL\n`, 'fragment');
    expect(t.statuses.at(-1)).toMatchObject({ state: 'error', errors: [{ severity: 'error', line: 1 }] });
    t.frame(0);
    expect(t.fake.named('drawArrays')).toHaveLength(1);
    t.engine.load('void main(){}', 'compute');
    expect(t.statuses.at(-1)!.state).toBe('unsupported');
  });

  it('feeds time uniforms and pauses on slow frames', () => {
    const t = make();
    t.engine.auto = { u_time: 'time' };
    t.engine.setVisible(true);
    t.engine.load(TOY, 'fragment');
    for (const now of [0, 100]) t.frame(now);
    expect(t.fake.named('uniform1f').at(-1)![1]).toBeCloseTo(0.1);
    t.frame(1000);
    t.frame(2000);
    expect(t.slow[0]).toContain('250 ms');
    expect(t.engine.clock.playing).toBe(false);
    expect(t.pending()).toBe(false);
    t.engine.dispose();
    expect(t.fake.live.size).toBe(0);
  });
});

describe('preview persistence', () => {
  const store = (): KeyValueStore => {
    const map = new Map<string, unknown>();
    return { get: async <T>(k: string) => map.get(k) as T | undefined, set: async (k, v) => void map.set(k, v), delete: async (k) => void map.delete(k) };
  };

  it('writes to .kekenik inside a workspace and to the app store otherwise', async () => {
    const fs = await memory({ 'C:/w/a.frag': '' });
    const env = { fs, store: store(), root: 'C:/w' };
    const state = { values: { speed: [2] }, textures: { iChannel0: 'tex/a.png' }, speed: 2, scale: 0.5 };
    await saveState(env, 'C:/w/a.frag', state);
    expect(await readText(fs, 'C:/w/.kekenik/shader-preview.json')).toContain('"a.frag"');
    expect(await loadState(env, 'C:/w/a.frag')).toEqual(state);
    await saveState(env, 'D:/loose.frag', state);
    expect(await loadState({ ...env, root: null }, 'D:/loose.frag')).toEqual(state);
  });

  it('does not trust the workspace file', () => {
    expect(sanitize({ values: { a: 'x', b: [1] }, textures: { x: 'https://evil/x.png', y: '../../secret.png', z: 'ok.png' }, speed: 1e9, scale: -1 })).toEqual({
      values: { b: [1] },
      textures: { z: 'ok.png' },
      speed: 8,
      scale: 0.25,
    });
    expect(sanitize(null).speed).toBe(1);
  });
});
