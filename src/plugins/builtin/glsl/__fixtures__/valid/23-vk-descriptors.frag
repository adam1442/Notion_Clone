#version 450
layout(location = 0) in vec2 inUv;
layout(location = 0) out vec4 outColor;
layout(set = 0, binding = 1) uniform texture2D uTexture;
layout(set = 0, binding = 2) uniform sampler uSampler;
layout(set = 1, binding = 0) uniform sampler2D uCombined;

void main()
{
  vec4 a = texture(sampler2D(uTexture, uSampler), inUv);
  vec4 b = texture(uCombined, inUv);
  outColor = mix(a, b, 0.5);
}
