// Recording WebGL2 double: enough state to check what the renderer creates, deletes and draws.
export interface FakeUniform {
  name: string;
  type: number;
  size?: number;
}

const CONSTANTS = {
  VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, COMPILE_STATUS: 3, LINK_STATUS: 4, ACTIVE_UNIFORMS: 5, TEXTURE_2D: 6, TEXTURE0: 100, RGBA: 7,
  UNSIGNED_BYTE: 8, TEXTURE_WRAP_S: 9, TEXTURE_WRAP_T: 10, REPEAT: 11, TRIANGLES: 12, UNPACK_FLIP_Y_WEBGL: 13,
  FLOAT: 0x1406, FLOAT_VEC2: 0x8b50, FLOAT_VEC3: 0x8b51, FLOAT_VEC4: 0x8b52, INT: 0x1404, INT_VEC2: 0x8b53, INT_VEC3: 0x8b54,
  INT_VEC4: 0x8b55, BOOL: 0x8b56, UNSIGNED_INT: 0x1405, FLOAT_MAT2: 0x8b5a, FLOAT_MAT3: 0x8b5b, FLOAT_MAT4: 0x8b5c, SAMPLER_2D: 0x8b5e,
};

export class FakeGl {
  readonly calls: [string, ...unknown[]][] = [];
  readonly live = new Set<{ kind: string }>();
  uniforms: FakeUniform[] = [];
  /** A source containing this text fails to compile. */
  failOn = '#FAIL';
  linkFails = false;

  static create(uniforms: FakeUniform[] = []): { fake: FakeGl; gl: WebGL2RenderingContext } {
    const fake = new FakeGl();
    fake.uniforms = uniforms;
    const gl = new Proxy(fake as unknown as Record<string, unknown>, {
      get(target, key: string) {
        if (key in CONSTANTS) return CONSTANTS[key as keyof typeof CONSTANTS];
        if (key in target) return typeof target[key] === 'function' ? (target[key] as (...a: unknown[]) => unknown).bind(target) : target[key];
        return (...args: unknown[]) => void (target as unknown as FakeGl).calls.push([key, ...args]);
      },
    });
    return { fake, gl: gl as unknown as WebGL2RenderingContext };
  }

  private make(kind: string): { kind: string; source?: string; shaders?: { source?: string }[] } {
    const object = { kind };
    this.live.add(object);
    this.calls.push([`create:${kind}`]);
    return object;
  }
  private drop(object: { kind: string }): void {
    this.live.delete(object);
    this.calls.push([`delete:${object.kind}`]);
  }

  count(kind: string): number {
    return [...this.live].filter((o) => o.kind === kind).length;
  }
  named(name: string): unknown[][] {
    return this.calls.filter((c) => c[0] === name).map((c) => c.slice(1));
  }

  createShader = () => this.make('shader');
  createProgram = () => this.make('program');
  createTexture = () => this.make('texture');
  createVertexArray = () => this.make('vao');
  deleteShader = (o: { kind: string }) => this.drop(o);
  deleteProgram = (o: { kind: string }) => this.drop(o);
  deleteTexture = (o: { kind: string }) => this.drop(o);
  deleteVertexArray = (o: { kind: string }) => this.drop(o);
  shaderSource = (s: { source?: string }, source: string) => void (s.source = source);
  getShaderParameter = (s: { source?: string }) => !s.source?.includes(this.failOn);
  getShaderInfoLog = (s: { source?: string }) => (s.source?.includes(this.failOn) ? "ERROR: 0:6: 'x' : undeclared identifier\n" : '');
  getProgramParameter = (_p: unknown, what: number) => (what === CONSTANTS.ACTIVE_UNIFORMS ? this.uniforms.length : !this.linkFails);
  getProgramInfoLog = () => 'link failed';
  getActiveUniform = (_p: unknown, i: number) => ({ name: this.uniforms[i].name, type: this.uniforms[i].type, size: this.uniforms[i].size ?? 1 });
  getUniformLocation = (_p: unknown, name: string) => ({ name });
}
