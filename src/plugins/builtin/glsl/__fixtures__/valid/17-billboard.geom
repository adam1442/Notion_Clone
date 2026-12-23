#version 330 core
layout(points) in;
layout(triangle_strip, max_vertices = 4) out;
uniform mat4 uProjection;
uniform float uSize;
in vec4 vColor[];
out vec4 gColor;
out vec2 gUv;

void main()
{
  vec4 center = gl_in[0].gl_Position;
  vec2 corners[4] = vec2[4](vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));
  for (int i = 0; i < 4; ++i) {
    gl_Position = uProjection * (center + vec4(corners[i] * uSize, 0.0, 0.0));
    gColor = vColor[0];
    gUv = corners[i] * 0.5 + 0.5;
    EmitVertex();
  }
  EndPrimitive();
}
