#version 450
#extension GL_GOOGLE_include_directive : require
#include "common.glsl"
#include "common.glsl"
layout(location = 0) in vec3 aPosition;
layout(location = 0) out float vShade;

void main()
{
  vShade = saturate(sin(aPosition.x * PI));
  gl_Position = vec4(aPosition, 1.0);
}
