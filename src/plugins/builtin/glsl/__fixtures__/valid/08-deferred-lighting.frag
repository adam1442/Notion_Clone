#version 430 core
#define MAX_LIGHTS 16
struct PointLight {
  vec4 positionRadius;
  vec4 color;
};
layout(std140, binding = 2) uniform Lights {
  PointLight lights[MAX_LIGHTS];
  int count;
};
layout(binding = 0) uniform sampler2D gPosition;
layout(binding = 1) uniform sampler2D gNormal;
layout(binding = 2) uniform sampler2D gAlbedoSpec;
in vec2 vUv;
out vec4 fragColor;

void main()
{
  vec3 pos = texture(gPosition, vUv).xyz;
  vec3 nrm = texture(gNormal, vUv).xyz;
  vec4 albedo = texture(gAlbedoSpec, vUv);
  vec3 result = albedo.rgb * 0.05;
  for (int i = 0; i < count && i < MAX_LIGHTS; ++i) {
    vec3 toLight = lights[i].positionRadius.xyz - pos;
    float dist = length(toLight);
    float attenuation = clamp(1.0 - dist / lights[i].positionRadius.w, 0.0, 1.0);
    result += albedo.rgb * lights[i].color.rgb * max(dot(nrm, toLight / dist), 0.0) * attenuation;
  }
  fragColor = vec4(result, 1.0);
}
