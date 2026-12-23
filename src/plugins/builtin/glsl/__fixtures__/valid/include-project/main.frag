#version 450
#extension GL_GOOGLE_include_directive : require
#include "common.glsl"
layout(location = 0) in float vShade;
layout(location = 0) out vec4 outColor;
layout(binding = 0) uniform Lights { Light light; };

void main()
{
  outColor = vec4(light.color * saturate(vShade), 1.0);
}
