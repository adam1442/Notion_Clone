#version 330 core
uniform sampler2D uImage;
uniform bool uHorizontal;
in vec2 vUv;
out vec4 fragColor;
const float weight[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);

void main()
{
  vec2 texel = 1.0 / vec2(textureSize(uImage, 0));
  vec3 result = texture(uImage, vUv).rgb * weight[0];
  for (int i = 1; i < 5; ++i) {
    vec2 step = uHorizontal ? vec2(texel.x * float(i), 0.0) : vec2(0.0, texel.y * float(i));
    result += texture(uImage, vUv + step).rgb * weight[i];
    result += texture(uImage, vUv - step).rgb * weight[i];
  }
  fragColor = vec4(result, 1.0);
}
