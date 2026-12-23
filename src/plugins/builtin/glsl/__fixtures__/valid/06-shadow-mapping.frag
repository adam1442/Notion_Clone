#version 330 core
in vec4 vLightSpacePos;
in vec3 vNormal;
uniform sampler2DShadow uShadowMap;
uniform vec3 uLightDir;
out vec4 fragColor;

float shadowFactor(vec4 lightSpace, float bias)
{
  vec3 proj = lightSpace.xyz / lightSpace.w * 0.5 + 0.5;
  float sum = 0.0;
  for (int x = -1; x <= 1; ++x) {
    for (int y = -1; y <= 1; ++y) {
      vec2 offset = vec2(x, y) / vec2(textureSize(uShadowMap, 0));
      sum += texture(uShadowMap, vec3(proj.xy + offset, proj.z - bias));
    }
  }
  return sum / 9.0;
}

void main()
{
  float ndl = max(dot(normalize(vNormal), -uLightDir), 0.0);
  float bias = max(0.005 * (1.0 - ndl), 0.0005);
  float lit = shadowFactor(vLightSpacePos, bias);
  fragColor = vec4(vec3(0.1 + 0.9 * ndl * lit), 1.0);
}
