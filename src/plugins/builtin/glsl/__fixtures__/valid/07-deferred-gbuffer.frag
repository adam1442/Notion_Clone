#version 330 core
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
uniform sampler2D uAlbedo;
uniform float uRoughness;
layout(location = 0) out vec3 gPosition;
layout(location = 1) out vec3 gNormal;
layout(location = 2) out vec4 gAlbedoSpec;

void main()
{
  gPosition = vWorldPos;
  gNormal = normalize(vNormal);
  gAlbedoSpec.rgb = texture(uAlbedo, vUv).rgb;
  gAlbedoSpec.a = 1.0 - uRoughness;
}
