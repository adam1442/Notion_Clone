#version 320 es
precision highp float;
layout(location = 0) in vec3 vNormal;
layout(location = 0) out vec4 fragColor;
precision highp samplerCubeArray;
uniform samplerCubeArray uEnvironment;

void main()
{
#ifdef GL_ES
  const float gain = 1.0;
#else
  const float gain = 0.0;
#endif
  fragColor = texture(uEnvironment, vec4(normalize(vNormal), 0.0)) * gain;
}
