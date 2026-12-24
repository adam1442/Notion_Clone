#version 330 core
in vec3 vNormal;
in vec2 vUv;
uniform sampler2D uAlbedo;
layout(location = 0) out vec4 fragColor;

void main()
{
  vec3 n = normalize(vNormal);
  float ndl = clamp(dot(n, normalize(vec3(0.3, 1.0, 0.2))), 0.0, 1.0);
  fragColor = vec4(texture(uAlbedo, vUv).rgb * (0.2 + 0.8 * ndl), 1.0);
}
