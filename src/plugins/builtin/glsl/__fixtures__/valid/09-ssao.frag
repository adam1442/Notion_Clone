#version 330 core
uniform sampler2D uDepth;
uniform sampler2D uNoise;
uniform vec3 uKernel[64];
uniform mat4 uProjection;
uniform vec2 uNoiseScale;
in vec2 vUv;
out float occlusion;
const int KERNEL_SIZE = 64;
const float RADIUS = 0.5;

void main()
{
  float depth = texture(uDepth, vUv).r;
  vec3 randomVec = normalize(vec3(texture(uNoise, vUv * uNoiseScale).xy, 0.0));
  float acc = 0.0;
  for (int i = 0; i < KERNEL_SIZE; ++i) {
    vec3 samplePos = uKernel[i] * RADIUS + randomVec * 0.01;
    vec4 offset = uProjection * vec4(samplePos, 1.0);
    offset.xy = offset.xy / offset.w * 0.5 + 0.5;
    float sampleDepth = texture(uDepth, offset.xy).r;
    acc += (sampleDepth >= depth + 0.025 ? 1.0 : 0.0);
  }
  occlusion = 1.0 - acc / float(KERNEL_SIZE);
}
