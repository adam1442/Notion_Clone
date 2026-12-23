#version 450
layout(input_attachment_index = 0, set = 0, binding = 0) uniform subpassInput inputColor;
layout(input_attachment_index = 1, set = 0, binding = 1) uniform subpassInput inputDepth;
layout(location = 0) out vec4 outColor;

void main()
{
  vec3 color = subpassLoad(inputColor).rgb;
  float depth = subpassLoad(inputDepth).r;
  outColor = vec4(color * (1.0 - depth * 0.5), 1.0);
}
