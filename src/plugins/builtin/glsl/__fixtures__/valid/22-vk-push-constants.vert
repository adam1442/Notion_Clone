#version 450
layout(location = 0) in vec3 inPosition;
layout(location = 1) in vec2 inUv;
layout(location = 0) out vec2 outUv;
layout(set = 0, binding = 0) uniform Camera { mat4 viewProjection; } camera;
layout(push_constant) uniform PushConstants {
  mat4 model;
  uint materialIndex;
} pc;

void main()
{
  outUv = inUv;
  gl_Position = camera.viewProjection * pc.model * vec4(inPosition, 1.0);
  gl_Position.y = -gl_Position.y;
}
