// Minimal WebGL2 renderer: one full-screen triangle, hot-swappable program, textures per sampler uniform.
// A program that fails to build leaves the previous one in place (the last good frame stays on screen).

export interface BuildResult {
  ok: boolean;
  log: string;
}

export type TextureSource = 'black' | 'white' | 'noise' | TexImageSource;

interface Active {
  location: WebGLUniformLocation;
  type: number;
  size: number;
}

const NOISE_SIZE = 256;

/** Deterministic value noise (xorshift), so screenshots are reproducible. */
export function noisePixels(size = NOISE_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  let state = 0x2545f491;
  for (let i = 0; i < out.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out[i] = state & 0xff;
  }
  return out;
}

export class PreviewRenderer {
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private uniforms = new Map<string, Active>();
  private samplers: string[] = [];
  private readonly textures = new Map<string, WebGLTexture>();
  private readonly sources = new Map<string, TextureSource>();
  private readonly sizes = new Map<string, [number, number]>();
  private built: { vertex: string; fragment: string } | null = null;
  private lost = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.vao = gl.createVertexArray();
  }

  get ready(): boolean {
    return this.program !== null && !this.lost;
  }

  get samplerNames(): readonly string[] {
    return this.samplers;
  }

  private shader(type: number, source: string): { shader: WebGLShader | null; log: string } {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) return { shader: null, log: 'The WebGL context is not available.' };
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return { shader, log: gl.getShaderInfoLog(shader) ?? '' };
    const log = gl.getShaderInfoLog(shader) || 'Compilation failed.';
    gl.deleteShader(shader);
    return { shader: null, log };
  }

  setProgram(vertex: string, fragment: string): BuildResult {
    const gl = this.gl;
    if (this.lost) return { ok: false, log: 'The graphics context is lost.' };
    const vs = this.shader(gl.VERTEX_SHADER, vertex);
    const fs = this.shader(gl.FRAGMENT_SHADER, fragment);
    const program = vs.shader && fs.shader ? gl.createProgram() : null;
    let log = fs.log || vs.log;
    let ok = false;
    if (program) {
      gl.attachShader(program, vs.shader!);
      gl.attachShader(program, fs.shader!);
      gl.linkProgram(program);
      ok = Boolean(gl.getProgramParameter(program, gl.LINK_STATUS));
      if (!ok) log = gl.getProgramInfoLog(program) || 'Linking failed.';
    }
    // Flagged for deletion now; freed together with the program.
    if (vs.shader) gl.deleteShader(vs.shader);
    if (fs.shader) gl.deleteShader(fs.shader);
    if (!ok) {
      if (program) gl.deleteProgram(program);
      return { ok: false, log };
    }
    if (this.program) gl.deleteProgram(this.program);
    this.program = program;
    this.built = { vertex, fragment };
    this.readUniforms();
    return { ok: true, log };
  }

  private readUniforms(): void {
    const gl = this.gl;
    const program = this.program!;
    this.uniforms = new Map();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (!info) continue;
      const location = gl.getUniformLocation(program, info.name);
      if (location) this.uniforms.set(info.name.replace(/\[0\]$/, ''), { location, type: info.type, size: info.size });
    }
    this.samplers = [...this.uniforms].filter(([, u]) => u.type === gl.SAMPLER_2D).map(([name]) => name).sort();
  }

  setTexture(name: string, source: TextureSource): void {
    this.sources.set(name, source);
    const old = this.textures.get(name);
    if (old) this.gl.deleteTexture(old);
    this.textures.delete(name);
  }

  private texture(name: string): WebGLTexture | null {
    const existing = this.textures.get(name);
    if (existing) return existing;
    const gl = this.gl;
    const texture = gl.createTexture();
    if (!texture) return null;
    const source = this.sources.get(name) ?? 'black';
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (source === 'black' || source === 'white') {
      const v = source === 'white' ? 255 : 0;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([v, v, v, 255]));
      this.sizes.set(name, [1, 1]);
    } else if (source === 'noise') {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, NOISE_SIZE, NOISE_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels());
      this.sizes.set(name, [NOISE_SIZE, NOISE_SIZE]);
    } else {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      const sized = source as { width: number; height: number };
      this.sizes.set(name, [sized.width, sized.height]);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.textures.set(name, texture);
    return texture;
  }

  private set(u: Active, v: readonly number[]): void {
    const gl = this.gl;
    const l = u.location;
    switch (u.type) {
      case gl.FLOAT: return gl.uniform1f(l, v[0]);
      case gl.FLOAT_VEC2: return gl.uniform2f(l, v[0], v[1]);
      case gl.FLOAT_VEC3: return u.size > 1 ? gl.uniform3fv(l, v as number[]) : gl.uniform3f(l, v[0], v[1], v[2]);
      case gl.FLOAT_VEC4: return gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      case gl.INT:
      case gl.BOOL: return gl.uniform1i(l, Math.round(v[0]));
      case gl.UNSIGNED_INT: return gl.uniform1ui(l, Math.max(0, Math.round(v[0])));
      case gl.INT_VEC2: return gl.uniform2i(l, Math.round(v[0]), Math.round(v[1]));
      case gl.INT_VEC3: return gl.uniform3i(l, Math.round(v[0]), Math.round(v[1]), Math.round(v[2]));
      case gl.INT_VEC4: return gl.uniform4i(l, Math.round(v[0]), Math.round(v[1]), Math.round(v[2]), Math.round(v[3]));
      case gl.FLOAT_MAT2: return gl.uniformMatrix2fv(l, false, v as number[]);
      case gl.FLOAT_MAT3: return gl.uniformMatrix3fv(l, false, v as number[]);
      case gl.FLOAT_MAT4: return gl.uniformMatrix4fv(l, false, v as number[]);
    }
  }

  draw(width: number, height: number, values: Readonly<Record<string, readonly number[]>>): boolean {
    const gl = this.gl;
    if (!this.ready) return false;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    this.samplers.forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.texture(name));
      gl.uniform1i(this.uniforms.get(name)!.location, unit);
    });
    for (const [name, uniform] of this.uniforms) {
      if (uniform.type === gl.SAMPLER_2D) continue;
      if (name === 'iChannelResolution') {
        this.set(uniform, [0, 1, 2, 3].flatMap((i) => [...(this.sizes.get(`iChannel${i}`) ?? [0, 0]), 1]).slice(0, uniform.size * 3));
      } else if (values[name]) {
        this.set(uniform, values[name]);
      }
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /** Blocks until the GPU finished, to time a frame. */
  sync(): void {
    const gl = this.gl;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  contextLost(): void {
    // Every object of the old context is invalid; forget them without calling delete.
    this.lost = true;
    this.program = null;
    this.vao = null;
    this.textures.clear();
  }

  contextRestored(): void {
    this.lost = false;
    this.vao = this.gl.createVertexArray();
    if (this.built) this.setProgram(this.built.vertex, this.built.fragment);
  }

  dispose(): void {
    const gl = this.gl;
    if (!this.lost) {
      if (this.program) gl.deleteProgram(this.program);
      if (this.vao) gl.deleteVertexArray(this.vao);
      for (const texture of this.textures.values()) gl.deleteTexture(texture);
    }
    this.program = null;
    this.vao = null;
    this.textures.clear();
    this.sources.clear();
    this.built = null;
  }
}
