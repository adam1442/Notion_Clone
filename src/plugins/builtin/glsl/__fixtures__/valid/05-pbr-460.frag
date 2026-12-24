#version 460 core
const float PI = 3.14159265359;

struct Material {
  vec3 albedo;
  float metallic;
  float roughness;
  float ao;
};

layout(location = 0) in vec3 vWorldPos;
layout(location = 1) in vec3 vNormal;
layout(location = 0) out vec4 outColor;

layout(binding = 0, std140) uniform Frame {
  vec3 cameraPos;
  vec3 lightPos;
  vec3 lightColor;
} frame;
layout(binding = 1) uniform MaterialBlock { Material material; };

float distributionGGX(vec3 N, vec3 H, float roughness)
{
  float a = roughness * roughness;
  float a2 = a * a;
  float NdotH = max(dot(N, H), 0.0);
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom);
}

float geometrySchlick(float NdotV, float roughness)
{
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0)
{
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

void main()
{
  vec3 N = normalize(vNormal);
  vec3 V = normalize(frame.cameraPos - vWorldPos);
  vec3 F0 = mix(vec3(0.04), material.albedo, material.metallic);
  vec3 L = normalize(frame.lightPos - vWorldPos);
  vec3 H = normalize(V + L);
  float NDF = distributionGGX(N, H, material.roughness);
  float G = geometrySchlick(max(dot(N, V), 0.0), material.roughness) * geometrySchlick(max(dot(N, L), 0.0), material.roughness);
  vec3 F = fresnelSchlick(max(dot(H, V), 0.0), F0);
  vec3 specular = NDF * G * F / max(4.0 * max(dot(N, V), 0.0) * max(dot(N, L), 0.0), 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - material.metallic);
  vec3 Lo = (kD * material.albedo / PI + specular) * frame.lightColor * max(dot(N, L), 0.0);
  vec3 color = Lo + vec3(0.03) * material.albedo * material.ao;
  color = color / (color + vec3(1.0));
  outColor = vec4(pow(color, vec3(1.0 / 2.2)), 1.0);
}
