#version 330 core
layout(std140) uniform Scene {
  mat4 viewProjection;
  vec4 fogColor;
  vec4 bones[32];
  float exposure;
} scene;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in int aBoneIndex;
out vec4 vFog;

void main()
{
  vec4 offset = scene.bones[aBoneIndex & 31];
  vFog = scene.fogColor * scene.exposure;
  gl_Position = scene.viewProjection * vec4(aPosition + offset.xyz, 1.0);
}
