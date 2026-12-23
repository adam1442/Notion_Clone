#version 400 core
layout(triangles, equal_spacing, ccw) in;
in vec3 tcPosition[];
uniform mat4 uViewProjection;

void main()
{
  vec3 p = gl_TessCoord.x * tcPosition[0] + gl_TessCoord.y * tcPosition[1] + gl_TessCoord.z * tcPosition[2];
  gl_Position = uViewProjection * vec4(normalize(p), 1.0);
}
