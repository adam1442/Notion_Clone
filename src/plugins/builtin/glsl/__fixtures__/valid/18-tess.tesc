#version 400 core
layout(vertices = 3) out;
in vec3 vPosition[];
out vec3 tcPosition[];
uniform float uTessLevel;

void main()
{
  tcPosition[gl_InvocationID] = vPosition[gl_InvocationID];
  if (gl_InvocationID == 0) {
    gl_TessLevelInner[0] = uTessLevel;
    gl_TessLevelOuter[0] = uTessLevel;
    gl_TessLevelOuter[1] = uTessLevel;
    gl_TessLevelOuter[2] = uTessLevel;
  }
}
